import { readGromaConfig } from '../../../infrastructure/config.ts'
import type { ScanSummary } from '../../model/types.ts'
import {
  changePluginSettings,
  type PluginSettings,
  type PluginSettingsAction,
  readPluginSettings,
} from '../../settings/plugins/settings.ts'
import { previewScan, type ScanPlan } from '../reconciliation/scan-plan.ts'
import type { Assignment } from '../reconciliation/scan-reconciler.ts'
import { type ScannerInstallOptions, updateNpmScanners } from './modules/inventory.ts'
import type { ProjectReadiness } from './modules/readiness.ts'
import { loadScannerRegistry, type ScanEvent, type ScannerRegistry } from './registry.ts'
import { watchObservations } from './source-watch.ts'

export type ScanAction =
  | { action: 'scan' }
  | { action: 'settings'; live: boolean; autoApply: boolean }
  | { action: 'apply' | 'discard'; id?: string }
  | ({ action: 'assign'; id?: string } & Assignment)

export type ScannerProgress =
  | { phase: 'preparing-scanners' | 'updating-architecture' }
  | { phase: 'scanning'; scanners: readonly string[]; details?: Readonly<Record<string, string>> }

function activeScannerDetails(active: ReadonlyMap<string, string | undefined>): Record<string, string> | undefined {
  const details: Record<string, string> = {}
  for (const [id, detail] of active) {
    if (detail !== undefined) details[id] = detail
  }
  return Object.keys(details).length ? details : undefined
}

/** The part of config.json scanning depends on; a change elsewhere, such as a work source, needs no rescan. */
async function scannerSignature(root: string): Promise<string> {
  const { scanners, exclude, useGitignore } = await readGromaConfig(root)
  return JSON.stringify({ scanners, exclude, useGitignore })
}

/** Owns scanner execution, settings state and the one source-adapter subscription for an open viewer. */
export async function createScannerSession(
  root: string,
  options: {
    scan?: boolean
    applyLive?: boolean
    canScan?: () => Promise<boolean>
    canManagePlugins?: () => Promise<boolean>
    onProgress?: (progress: ScannerProgress) => void
    onSettings?: (settings: PluginSettings) => void
    /** Reports asynchronous errors; startup and change failures reject their promises. */
    onError?: (error: unknown) => void
    onPluginsChanged?: () => void | Promise<void>
    onFold?: (summary: ScanSummary) => void | Promise<void>
    watchesFile?: (file: string) => boolean
  } & ScannerInstallOptions = {},
) {
  options.onProgress?.({ phase: 'preparing-scanners' })
  let state = await readPluginSettings(root, [], options)
  let checks: ProjectReadiness[] = []
  let watcher: Awaited<ReturnType<typeof watchObservations>> | undefined
  let registry: ScannerRegistry
  let pending: ScanPlan | undefined
  let live = true
  let refreshAll = true
  let autoApply = options.applyLive === true
  let busy = false
  let message = ''
  let scannerConfig = ''
  let closed = false
  const updates = new AbortController()
  const sessionAbort = new AbortController()
  let updateCheck: Promise<void> | undefined
  let serial = Promise.resolve()
  const listeners = new Set<(state: PluginSettings) => void>()
  const activeScanners = new Map<string, string | undefined>()

  function scanProgress(event: ScanEvent) {
    if (event.type === 'start') activeScanners.set(event.scanner, undefined)
    else if (event.type === 'progress') {
      if (!activeScanners.has(event.scanner)) return
      activeScanners.set(event.scanner, event.detail)
    } else activeScanners.delete(event.scanner)
    const details = activeScannerDetails(activeScanners)
    options.onProgress?.(
      activeScanners.size
        ? { phase: 'scanning', scanners: [...activeScanners.keys()], ...(details ? { details } : {}) }
        : { phase: 'preparing-scanners' },
    )
  }
  function publish(next: PluginSettings) {
    if (closed) return
    state = next
    options.onSettings?.(state)
    for (const listener of listeners) listener(state)
  }
  async function report(error: unknown, notifyError = true) {
    const message = error instanceof Error ? error.message : String(error)
    const next = await readPluginSettings(root, checks, options)
    publish({ ...next, notice: { tone: 'error', message } })
    if (notifyError) options.onError?.(error)
  }
  async function allowed() {
    return !closed && (!options.canScan || (await options.canScan()))
  }
  async function runScan(files?: string[], signal = sessionAbort.signal) {
    if (!(await allowed())) throw new Error('Scan access denied')
    busy = true
    pending = undefined
    message = 'Scanning source files...'
    try {
      if ((await scannerSignature(root)) !== scannerConfig)
        throw new Error('Scanner settings changed. Reopen the project.')
      // Refresh the complete selection after a pause or a failed/stale fold.
      const changes = refreshAll ? undefined : files
      refreshAll = true
      const {
        batch: { observations, failures },
        plan,
      } = await previewScan(root, registry, { files: changes, progress: scanProgress, signal })
      if (signal.aborted || !(await allowed())) return
      const { summary, preview } = plan
      refreshAll = failures.length > 0
      pending = plan
      message = registry.scannerIds.length ? 'Preview ready' : 'Configure scanners in Settings to begin.'
      if (files?.length && autoApply && !failures.length && !preview.conflicts.length) {
        await plan.apply(allowed)
        pending = undefined
        message = 'Live changes applied'
      }
      checks = [
        ...observations.map(
          (observation): ProjectReadiness => ({
            id: observation.scanner.id,
            package: 'found',
            project: 'ready',
            message: 'Scan completed.',
          }),
        ),
        ...failures.map(
          (failure): ProjectReadiness => ({
            id: failure.scanner,
            package: 'found',
            project: 'blocked',
            message: failure.message,
          }),
        ),
      ]
      publish(await readPluginSettings(root, checks, options))
      if (observations.length || failures.length || files?.some(file => options.watchesFile?.(file))) {
        await options.onFold?.(summary)
      }
    } catch (error) {
      refreshAll = true
      message = error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      busy = false
    }
  }

  async function review(input: ScanAction) {
    if (!(await allowed())) throw new Error('Scan access denied')
    if (input.action === 'scan') return runScan()
    if (input.action === 'settings') {
      if (typeof input.live !== 'boolean' || typeof input.autoApply !== 'boolean')
        throw new Error('Invalid scan settings')
      if (input.live !== live) refreshAll = true
      live = input.live
      autoApply = live && input.autoApply
      return
    }
    if (!pending || pending.preview.id !== input.id) throw new Error('Preview expired. Review the latest scan.')
    busy = true
    try {
      if (input.action === 'assign') {
        pending = await pending.assign(input)
        message = 'Ownership added to preview'
        return
      }
      if (input.action === 'apply') {
        await pending.apply(allowed)
        const { summary } = pending
        pending = undefined
        message = 'Changes applied'
        await options.onFold?.(summary)
      } else if (input.action === 'discard') {
        pending = undefined
        message = 'Preview discarded'
      } else throw new Error('Invalid scan action')
    } finally {
      busy = false
    }
  }
  async function start(scan: boolean) {
    await watcher?.close()
    watcher = undefined
    if (closed || (options.canScan && !(await options.canScan()))) return
    scannerConfig = await scannerSignature(root)
    checks = []
    publish(await readPluginSettings(root, checks, options))
    pending = undefined
    refreshAll = true
    registry = await loadScannerRegistry(root, options)
    if (closed) return
    // With no selected scanner, only declaration matching runs; no scan evidence is written.
    watcher = await watchObservations(root, registry, {
      scan,
      signal: sessionAbort.signal,
      canScan: options.canScan,
      onScan: scanProgress,
      onChange: async (files, signal) => {
        if (!files.length) return runScan(files, signal)
        // Do not await the session queue here. A reconfiguration can close this watcher.
        void enqueue(async () => {
          if (live && !signal.aborted) await runScan(files, signal)
        })
      },
      onError: report,
      watchesFile: options.watchesFile,
    })
  }
  function enqueue(action: () => Promise<void>, propagate = false): Promise<void> {
    const next = serial
      .then(async () => {
        if (!closed) await action()
      })
      .catch(async error => {
        await report(error, !propagate)
        if (propagate) throw error
      })
    serial = next.catch(() => {})
    return next
  }
  function reconfigure() {
    return enqueue(async () => {
      if (options.canScan && !(await options.canScan())) {
        await watcher?.close()
        watcher = undefined
        return
      }
      if ((await scannerSignature(root)) !== scannerConfig) await start(true)
      else await refresh()
    })
  }
  const ready = enqueue(() => start(options.scan !== false), true)
  // One background check belongs to this session. Registry work never joins the startup/close queue.
  function checkUpdates(): Promise<void> {
    if (closed) return Promise.resolve()
    if (updateCheck) return updateCheck
    updateCheck = ready
      .then(
        async () => {
          if (options.canManagePlugins && !(await options.canManagePlugins())) return
          if (!closed && (await updateNpmScanners(root, { ...options, signal: updates.signal }))) await reconfigure()
        },
        () => {},
      )
      .catch(error => {
        if (!closed) return report(error)
      })
      .finally(() => {
        updateCheck = undefined
      })
    return updateCheck
  }

  if (options.applyLive) void checkUpdates()

  /** Refresh local settings immediately; check starts background updates without waiting for them. */
  async function refresh(check = false) {
    if (check) void checkUpdates()
    publish(await readPluginSettings(root, checks, options))
    return state
  }

  return {
    /** Resolves after the initial scan and failure reporting; rejects when session setup fails. */
    ready,
    get state() {
      return state
    },
    scanState: () => ({
      live,
      autoApply,
      busy,
      message,
      scanners: [...activeScanners.keys()],
      preview: pending?.preview,
    }),
    review: (input: ScanAction) => enqueue(() => review(input), true),
    subscribe(listener: (state: PluginSettings) => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    refresh,
    checkUpdates,
    scanOnOpen: () => enqueue(() => start(true), true),
    reconfigure,
    change(action: PluginSettingsAction) {
      return enqueue(async () => {
        if (options.canManagePlugins && !(await options.canManagePlugins())) throw new Error('Plugin management denied')
        if (action.action === 'automatic-updates') {
          await changePluginSettings(root, action, options)
          await refresh(action.enabled)
          return
        }
        // Stop in-flight evidence before a new selection can own source updates.
        await watcher?.close()
        watcher = undefined
        try {
          await changePluginSettings(root, action, options)
          await options.onPluginsChanged?.()
        } catch (error) {
          await start(true)
          throw error
        }
        await start(true)
      }, true)
    },
    async close() {
      closed = true
      updates.abort()
      sessionAbort.abort()
      await serial
      await watcher?.close()
    },
  }
}
export type ScannerSession = Awaited<ReturnType<typeof createScannerSession>>
