import { readGromaConfig, updateGromaConfig } from '../../../infrastructure/config.ts'
import { workspaceChildren } from '../../workspaces/workspace-context.ts'
import { type PluginSettings, type PluginSettingsAction, type ScannerSetting, scannerNotice } from './settings-model.ts'

export * from './settings-model.ts'

import { officialScannerCatalog } from '../../scanning/runtime/modules/catalog.ts'
import type { ScannerDiscovery } from '../../scanning/runtime/modules/discovery.ts'
import { discoverWithModules } from '../../scanning/runtime/modules/discovery.ts'
import type { ScannerInstallOptions, ScannerModuleLocation } from '../../scanning/runtime/modules/inventory.ts'
import { parseScannerSource } from '../../scanning/runtime/modules/package.ts'
import { selectPublishedScanner } from '../../scanning/runtime/modules/published.ts'
import type { ProjectReadiness } from '../../scanning/runtime/modules/readiness.ts'
import {
  addPlugin,
  removePlugin,
  restoreFailure,
  restoreMissingPlugins,
  restorePlugin,
  updatePlugin,
} from './management.ts'

/** Optional registry reads for an open settings dialog: newer releases of listed npm scanners. Scan readiness stays unchanged. */
export async function withPluginUpgrades(settings: PluginSettings, registry?: string): Promise<PluginSettings> {
  const upgrades: NonNullable<PluginSettings['upgrades']> = {}
  await Promise.all(
    settings.plugins.map(async plugin => {
      if (!plugin.source || !plugin.version || plugin.status === 'missing') return
      const source = parseScannerSource('.', plugin.source)
      if (source.kind !== 'npm') return
      try {
        const release = await selectPublishedScanner(source.name, registry)
        if (Bun.semver.order(release.version, plugin.version) > 0)
          upgrades[plugin.source] = { version: release.version }
      } catch (error) {
        upgrades[plugin.source] = { error: error instanceof Error ? error.message : String(error) }
      }
    }),
  )
  return { ...settings, upgrades }
}

function readinessStatus(check: ProjectReadiness): ScannerSetting['status'] {
  if (check.package === 'missing') return 'missing'
  return check.project
}

function projectMatch(technologies: string[], matches: string[]): ScannerSetting['match'] {
  if (!technologies.length) return 'unknown'
  return matches.length ? 'matched' : 'none'
}

function installedSetting(
  module: ScannerModuleLocation,
  proposal: ScannerDiscovery,
  checks: readonly ProjectReadiness[],
): ScannerSetting {
  const official = officialScannerCatalog.find(item => item.id === module.id)
  const metadata = module.status === 'found' ? module.discovery : undefined
  const technologies = metadata?.technologies ?? official?.technologies ?? []
  const matches = [
    ...new Set(
      proposal.findings.filter(finding => technologies.includes(finding.technology)).map(finding => finding.file),
    ),
  ]
  const readiness = checks.find(check => check.id === module.id)
  const base: ScannerSetting = {
    kind: 'scanner',
    id: module.id,
    name: module.status === 'found' ? module.name : module.id,
    listed: true,
    source: module.source,
    version: module.status === 'found' ? module.version : undefined,
    official: official !== undefined,
    technologies,
    matches,
    match: projectMatch(technologies, matches),
    status: module.status === 'missing' ? 'missing' : 'unchecked',
    message: '',
  }
  if (readiness && module.status === 'found') {
    base.status = readinessStatus(readiness)
    base.message = readiness.message
  }
  if (module.status === 'missing') base.message = `Package missing: ${module.source}`
  const candidate = proposal.recommendations.find(item => item.id === module.id)
  if (module.status === 'found' && candidate?.status === 'incompatible') {
    base.status = 'blocked'
    base.message = candidate.reason
  }
  return base
}

/**
 * The scanner rows and the notice they produce; `readPluginSettings` adds the rows of the other plugin kinds.
 * Product state shared by terminal, web and CLI; no architecture concepts or guessed coverage scores.
 * `mountsProjects` is true when the folder has registered children (see scannerNotice).
 */
export function scannerSettingsState(
  proposal: ScannerDiscovery,
  modules: readonly ScannerModuleLocation[],
  mountsProjects: boolean,
  checks: readonly ProjectReadiness[] = [],
): { plugins: ScannerSetting[]; notice: PluginSettings['notice']; limits: string[] } {
  const scanners = modules.map(module => installedSetting(module, proposal, checks))
  const covered = new Set(
    scanners
      .filter(item => item.match === 'matched' && ['ready', 'unchecked'].includes(item.status))
      .flatMap(item => item.technologies),
  )
  for (const candidate of proposal.recommendations) {
    if (modules.some(module => module.id === candidate.id)) continue
    const official = officialScannerCatalog.find(item => item.id === candidate.id)
    const technologies = official?.technologies ?? []
    if (technologies.length && technologies.every(technology => covered.has(technology))) continue
    scanners.push({
      kind: 'scanner',
      id: candidate.id,
      name: candidate.package,
      listed: false,
      official: official !== undefined,
      technologies,
      matches: [...new Set(candidate.evidence.map(finding => finding.file))],
      match: candidate.evidence.length ? 'matched' : 'none',
      status: 'available',
      message: candidate.reason,
      installSource: candidate.installSource,
    })
  }
  return {
    plugins: scanners,
    notice: scannerNotice(scanners, proposal.limits, mountsProjects),
    limits: proposal.limits,
  }
}

export async function readPluginSettings(
  root: string,
  checks: readonly ProjectReadiness[] = [],
  options: ScannerInstallOptions = {},
): Promise<PluginSettings> {
  try {
    const [{ proposal, modules }, config] = await Promise.all([
      discoverWithModules(root, options),
      readGromaConfig(root),
    ])
    const mountsProjects = (workspaceChildren(root) ?? []).length > 0
    const state = scannerSettingsState(proposal, modules, mountsProjects, checks)
    return { ...state, automaticUpdates: config.automaticUpdates === true }
  } catch (error) {
    return {
      automaticUpdates: false,
      plugins: [],
      notice: { tone: 'error', message: error instanceof Error ? error.message : String(error) },
      limits: [],
    }
  }
}

export async function changePluginSettings(
  root: string,
  action: PluginSettingsAction,
  options: ScannerInstallOptions = {},
): Promise<void> {
  switch (action.action) {
    case 'automatic-updates':
      await updateGromaConfig(root, config => ({ ...config, automaticUpdates: action.enabled }))
      return
    case 'add':
      await addPlugin(root, action.source, options)
      return
    case 'remove':
      await removePlugin(root, action.id)
      return
    case 'restore':
      await restorePlugin(root, action.id, options)
      return
    case 'update':
      await updatePlugin(root, action.id, action.source, options)
      return
    case 'retry':
      return
    case 'install-recommended':
      await installRecommended(root, options)
      return
    case 'install-missing': {
      const { failed } = await restoreMissingPlugins(root, undefined, options)
      if (failed.length) throw restoreFailure(failed)
      return
    }
    case 'install': {
      const item = (await readPluginSettings(root, [], options)).plugins.find(plugin => plugin.id === action.id)
      if (!item?.installSource) throw new Error('This plugin is no longer offered. Review the current plugin list.')
      await addPlugin(root, item.installSource, options)
    }
  }
}

/** Adds every recommended scanner, keeping those that install when another fails. */
async function installRecommended(root: string, options: ScannerInstallOptions) {
  const settings = await readPluginSettings(root, [], options)
  const errors: string[] = []
  for (const item of settings.plugins) {
    if (item.kind !== 'scanner' || item.listed || !item.installSource) continue
    try {
      await addPlugin(root, item.installSource, options)
    } catch (error) {
      errors.push(`${item.id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
}

export function parsePluginSettingsAction(input: unknown): PluginSettingsAction {
  if (!input || typeof input !== 'object') throw new Error('Plugin action required')
  const value = input as Record<string, unknown>
  const action = value.action
  if (action === 'automatic-updates' && typeof value.enabled === 'boolean') return { action, enabled: value.enabled }
  if (action === 'retry' || action === 'install-recommended' || action === 'install-missing') return { action }
  if (action === 'add' && typeof value.source === 'string') return { action, source: value.source }
  if (typeof value.id !== 'string') throw new Error('Plugin id required')
  if (action === 'update' && (value.source === undefined || typeof value.source === 'string'))
    return { action, id: value.id, source: value.source }
  if (action === 'install' || action === 'restore' || action === 'remove') return { action, id: value.id }
  throw new Error('Unknown plugin action')
}
