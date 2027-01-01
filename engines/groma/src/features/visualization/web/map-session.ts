import type { WorkSource } from '@devkit/work-source'
import { EMPTY_WORK_SNAPSHOT } from '@devkit/work-source'
import { watchArchitecture } from '../../../infrastructure/architecture-watch.ts'
import { readGromaConfig } from '../../../infrastructure/config.ts'
import { GromaBusyError, GromaFileSystem } from '../../../infrastructure/groma-filesystem.ts'
import { assetGetResponse, assetUploadResponse } from '../../../shared/assets.ts'
import { itemAt } from '../../../shared/require-value.ts'
import { writes } from '../../authoring/authoring.ts'
import { EditConflict } from '../../authoring/authoring-conflict.ts'
import type { StructuralResult } from '../../authoring/curate.ts'
import { generateCover } from '../../export/web/sharing/images.ts'
import { ownedFiles } from '../../history/comparison.ts'
import { listGitRevisions, trackedSuperprojectHistoryPaths } from '../../history/revisions.ts'
import { atRevision, readComparison } from '../../history/snapshots.ts'
import { ScannerPool } from '../../scanning/runtime/pool.ts'
import { pluginPresence } from '../../settings/plugins/management.ts'
import { parsePluginSettingsAction, withPluginUpgrades } from '../../settings/plugins/settings.ts'
import { loadThemes } from '../../settings/themes/configured.ts'
import { pinsOf } from '../../work/pins.ts'
import { workSourceSession } from '../../work/sources.ts'
import { superprojectTreeIfConfigured } from '../../workspaces/supergraph.ts'
import {
  qualifyWriteResult,
  resolveSupergraphWriteTarget,
  sourceSelectionResponse,
} from '../../workspaces/web/supergraph-routes.ts'
import { pathInProject, type WorkspaceMount } from '../../workspaces/web/workspace/mount.ts'
import type { ProjectAccess } from '../../workspaces/workspace-context.ts'
import { measuredSheetScene } from '../layout/scene.ts'
import { readTaskDiff } from '../shared/source/diff.ts'
import { renderPage } from './page.ts'
import type { WebMapPayload, WebPayload, WebRevision, WebWorkPayload } from './payload.ts'
import { bundleRenderer, loadMapRoot } from './runtime.ts'
import type { StartupProgress } from './startup/progress.ts'
import { eventStreamResponse } from './startup/progress.ts'

async function loadMap(
  repositoryRoot: string,
  revisions: WebRevision[],
  revision: WebRevision | null,
  onProgress?: (progress: StartupProgress) => void | Promise<void>,
): Promise<Omit<WebMapPayload, 'generation'>> {
  const snapshot =
    revision === null
      ? await loadMapRoot(repositoryRoot, { reviewLinks: true, onProgress: phase => onProgress?.({ phase }) })
      : await atRevision(repositoryRoot, revision, loadMapRoot)
  return { ...snapshot, revision, revisions }
}

/**
 * Owns the ready map, its request handlers, and its live subscriptions. A read-only map runs no scanner (no scan and
 * no source watch) and refuses every write; devkit browser opens one when plugins config.json lists are missing.
 */
export async function createWebMapSession(
  repositoryRoot: string,
  options: {
    workSource?: WorkSource
    workSourceFor?: (root: string) => Promise<WorkSource>
    access?: Required<ProjectAccess>
    scannerPool?: ScannerPool
    scan?: boolean
    readOnly?: boolean
    onProgress?: (progress: StartupProgress) => void | Promise<void>
    mount?: WorkspaceMount
    themeFiles?: readonly string[]
  } = {},
): Promise<{ fetch: (request: Request) => Promise<Response>; close: () => Promise<void> }> {
  options.onProgress?.({ phase: 'preparing-viewer' })
  const renderer = await bundleRenderer()
  let superTree = await superprojectTreeIfConfigured(repositoryRoot)
  const workSource = await workSourceSession(repositoryRoot, options.workSource, options.workSourceFor)
  let revisions: WebRevision[] = []
  let revisionRead: Promise<WebRevision[]> | undefined
  let map: WebMapPayload
  const sourceFiles = new Set<string>()
  let workState: Omit<WebWorkPayload, 'pins'> = {
    workGeneration: 0,
    work: EMPTY_WORK_SNAPSHOT,
  }
  let closed = false
  /** Covers of the current map, keyed by the whole theme definition so an edited theme file gets a fresh cover. */
  const covers = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()
  const clients = new Set<ReadableStreamDefaultController<Uint8Array>>()
  const encoder = new TextEncoder()

  function workPayload(): WebWorkPayload {
    return {
      ...workState,
      pins: pinsOf(workState.work.items, map.world, workState.work.statuses.at(-1), workState.work.defaultStatus),
    }
  }

  function payload(): WebPayload {
    return { ...map, ...workPayload() }
  }

  /** History is read once when requested; opening the current map does not need snapshots. */
  function readRevisions(): Promise<WebRevision[]> {
    revisionRead ??= (async () => {
      if (superTree !== undefined && (await trackedSuperprojectHistoryPaths(repositoryRoot, superTree)) === undefined) {
        return []
      }
      const next = await listGitRevisions(repositoryRoot)
      revisions = next
      map = { ...map, revisions }
      return revisions
    })()
    return revisionRead
  }

  async function payloadAt(revisionId: string | null): Promise<WebPayload | Response> {
    if (revisionId === null) return payload()
    const revision = (await readRevisions()).find(candidate => candidate.id === revisionId)
    if (revision === undefined) return new Response('Unknown DevKit Architecture revision', { status: 404 })
    try {
      const snapshot = await loadMap(repositoryRoot, revisions, revision)
      if (snapshot.project === null) throw new Error('No DevKit architecture in this commit')
      return {
        generation: map.generation,
        ...snapshot,
        workGeneration: workState.workGeneration,
        work: EMPTY_WORK_SNAPSHOT,
        pins: [],
      }
    } catch (error) {
      return new Response(`Cannot open this revision: ${error instanceof Error ? error.message : String(error)}`, {
        status: 422,
      })
    }
  }

  /** The two revisions a request compares, older first whichever order it names; undefined for a request about one revision. */
  async function comparedPair(url: URL): Promise<[WebRevision | null, WebRevision | null] | Response | undefined> {
    const fromId = url.searchParams.get('from')
    if (fromId === null) return undefined
    const toId = url.searchParams.get('revision')
    const history = await readRevisions()
    const from = fromId === '' ? null : history.find(item => item.id === fromId)
    const to = toId === null ? null : history.find(item => item.id === toId)
    if (from === undefined || to === undefined) return new Response('Unknown revision', { status: 404 })
    if (from?.id === to?.id) return new Response('Choose two different revisions', { status: 400 })
    // Older means lower in the newest-first history list, as the time machine shows it; the working tree is newest.
    const position = (revision: WebRevision | null): number => (revision === null ? -1 : history.indexOf(revision))
    return position(from) < position(to) ? [to, from] : [from, to]
  }

  async function payloadFor(url: URL): Promise<WebPayload | Response> {
    const pair = await comparedPair(url)
    if (pair === undefined) return payloadAt(url.searchParams.get('revision'))
    return pair instanceof Response ? pair : comparisonAt(...pair)
  }

  /** Both revisions' architecture and the changes between them, without laying out the map. */
  async function compare(from: WebRevision | null, to: WebRevision | null) {
    const compared = await readComparison(repositoryRoot, from, to)
    for (const component of Object.values(compared.comparison.components)) {
      for (const { file } of component.files) sourceFiles.add(file)
    }
    return compared
  }

  function comparisonError(error: unknown): Response {
    return new Response(`Cannot compare these revisions: ${error instanceof Error ? error.message : String(error)}`, {
      status: 422,
    })
  }

  async function comparisonAt(from: WebRevision | null, to: WebRevision | null): Promise<WebPayload | Response> {
    try {
      const started = performance.now()
      const compared = await compare(from, to)
      const loaded = performance.now()
      const sheet = measuredSheetScene(compared.world)
      return {
        ...compared,
        revision: to,
        revisions,
        generation: map.generation,
        sheet: sheet.scene,
        workGeneration: workState.workGeneration,
        work: EMPTY_WORK_SNAPSHOT,
        pins: [],
        timings: {
          architectureLoadMilliseconds: loaded - started,
          ...sheet.timings,
          totalMilliseconds: performance.now() - started,
        },
      }
    } catch (error) {
      return comparisonError(error)
    }
  }

  /** What a code or source request reads; inside a comparison that is both revisions, never a new map layout. */
  async function selectionFor(url: URL): Promise<Pick<WebPayload, 'world' | 'revision' | 'comparison'> | Response> {
    const pair = await comparedPair(url)
    if (pair === undefined) return payloadAt(url.searchParams.get('revision'))
    if (pair instanceof Response) return pair
    try {
      const { world, comparison } = await compare(...pair)
      return { world, revision: pair[1], comparison }
    } catch (error) {
      return comparisonError(error)
    }
  }

  /** Answers `/code.json` with a component's code structure and `/source.json` with one of its files. */
  async function sourceSelection(url: URL, reads: 'code' | 'source'): Promise<Response> {
    const selected = await selectionFor(url)
    if (selected instanceof Response) return selected
    return sourceSelectionResponse(repositoryRoot, superTree, selected, url, reads, canScan)
  }

  function worldEvent(): Uint8Array {
    return encoder.encode(`event: world\ndata: ${JSON.stringify(payload())}\n\n`)
  }

  function workEvent(): Uint8Array {
    return encoder.encode(`event: work\ndata: ${JSON.stringify(workPayload())}\n\n`)
  }

  function broadcast(chunk: Uint8Array): void {
    for (const client of clients) {
      try {
        client.enqueue(chunk)
      } catch {
        clients.delete(client)
      }
    }
  }

  let worldChain = Promise.resolve()
  async function reloadWorld(): Promise<void> {
    if (closed) return
    superTree = await superprojectTreeIfConfigured(repositoryRoot)
    const next = await loadMap(repositoryRoot, revisions, null, options.onProgress)
    if (closed) return
    map = {
      generation: map.generation + 1,
      ...next,
    }
    for (const file of ownedFiles(map.world)) sourceFiles.add(file)
    covers.clear()
    broadcast(worldEvent())
  }

  function publishWorld(): Promise<void> {
    const run = worldChain.then(reloadWorld)
    worldChain = run.catch(() => {})
    return run
  }

  let workChain = Promise.resolve()
  function publishWork(): void {
    workChain = workChain.then(async () => {
      const work = await workSource.read().catch(() => EMPTY_WORK_SNAPSHOT)
      if (closed) return
      workState = {
        workGeneration: workState.workGeneration + 1,
        work,
      }
      broadcast(workEvent())
    })
  }

  let initialScan = true
  const access = options.access
  const canScan = async (root: string) => !options.readOnly && (!access || (await access.canScan(root)))
  const permissions = (root: string) => ({
    canScan: () => canScan(root),
    canManagePlugins: () => access?.canManagePlugins(root) ?? Promise.resolve(true),
  })
  const pool = options.scannerPool ?? new ScannerPool()
  const mounted = new Map<string, Awaited<ReturnType<ScannerPool['acquire']>>>()
  async function syncMounted(root: string) {
    if (!superTree?.architectureProjects.some(project => project.root === root) || !(await canScan(root))) {
      await mounted.get(root)?.close()
      mounted.delete(root)
      return
    }
    const existing = mounted.get(root)
    if (existing) return existing.reconfigure()
    // Only run already installed, explicitly configured scanners. Never install on behalf of a combined map.
    if (!(await readGromaConfig(root)).scanners.length || (await pluginPresence(root)).some(item => !item.present))
      return
    const handle = await pool.acquire(root, {
      ...permissions(root),
      scan: false,
      onFold: () => (initialScan || closed ? undefined : publishWorld()),
      onError: error => console.warn('Architecture scanner', root, error),
    })
    if (closed || mounted.has(root)) await handle.close()
    else mounted.set(root, handle)
  }
  const scannerSession =
    superTree !== undefined || !(await canScan(repositoryRoot))
      ? undefined
      : await pool.acquire(repositoryRoot, {
          ...permissions(repositoryRoot),
          onPluginsChanged: () => workSource.reconfigure(),
          scan: options.scan === true && (await readGromaConfig(repositoryRoot)).scanners.length > 0,
          watchesFile: file => sourceFiles.has(file),
          onProgress: options.onProgress,
          onFold: () => (initialScan ? undefined : publishWorld()),
          async onSettings(settings) {
            if (access && !(await access.canManagePlugins(repositoryRoot))) return
            if (!closed) broadcast(encoder.encode(`event: plugin-settings\ndata: ${JSON.stringify(settings)}\n\n`))
          },
        })

  // Initial folds are included in this map; later folds queue behind its load.
  worldChain = loadMap(repositoryRoot, revisions, null, options.onProgress).then(next => {
    map = { generation: 1, ...next }
    for (const file of ownedFiles(map.world)) sourceFiles.add(file)
  })
  initialScan = false
  try {
    await worldChain
  } catch (error) {
    closed = true
    await scannerSession?.close()
    throw error
  }
  options.onProgress?.({ phase: 'opening-map' })
  const watchedRoots = [repositoryRoot, ...(superTree?.recordProjects.map(project => project.root) ?? [])]
  const architectureWatches: Awaited<ReturnType<typeof watchArchitecture>>[] = []
  try {
    for (const targetRoot of new Set(watchedRoots)) {
      if (!GromaFileSystem.find(targetRoot)) continue
      const refresh = () =>
        syncMounted(targetRoot).catch(error => console.warn('Architecture scanner', targetRoot, error))
      architectureWatches.push(
        await watchArchitecture(targetRoot, {
          onChange: async () => {
            if (access && !(await access.canRead(targetRoot))) return
            await workSource.reconfigure()
            await scannerSession?.reconfigure()
            await refresh()
            await publishWorld()
          },
        }),
      )
      await refresh()
    }
  } catch (error) {
    closed = true
    await Promise.all([...architectureWatches, ...mounted.values(), scannerSession].map(item => item?.close()))
    throw error
  }
  const workWatch = workSource.watch(() => {
    void publishWork()
  })

  type Route = (request: Request, url: URL) => Response | Promise<Response>

  function rendererResponse(): Response {
    return new Response(renderer, {
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  }

  async function worldResponse(_request: Request, url: URL): Promise<Response> {
    const selected = await payloadFor(url)
    return selected instanceof Response ? selected : Response.json(selected)
  }

  async function taskResponse(url: URL, kind: 'item' | 'diff'): Promise<Response> {
    const taskId = url.searchParams.get('task')
    const item = workState.work.items.find(candidate => candidate.id === taskId)
    if (item === undefined) return new Response('Task not found', { status: 404 })
    try {
      const data =
        kind === 'diff'
          ? await readTaskDiff(repositoryRoot, item, workState.work, superTree)
          : await workSource.readItem(item.id)
      return Response.json(data)
    } catch (error) {
      return new Response(error instanceof Error ? error.message : String(error), { status: 404 })
    }
  }

  /** Publish successful writes; conflicts preserve all field values for the editor. */
  async function writeResponse<Input>(
    request: Request,
    write: (repositoryRoot: string, input: Input) => Promise<string | StructuralResult>,
  ): Promise<Response> {
    try {
      const input = (await request.json()) as Input
      const run = worldChain.then(async () => {
        const { targetRoot, localInput, sliceKey } = resolveSupergraphWriteTarget(repositoryRoot, superTree, input)
        if (access && !(await access.canWrite(targetRoot))) return new Response('Write denied', { status: 403 })
        const result = qualifyWriteResult(sliceKey, superTree, await write(targetRoot, localInput))
        await reloadWorld()
        return Response.json(typeof result === 'string' ? { id: result } : result)
      })
      worldChain = run.then(
        () => {},
        () => {},
      )
      return await run
    } catch (error) {
      if (error instanceof EditConflict)
        return Response.json({ code: error.code, message: error.message, conflicts: error.conflicts }, { status: 409 })
      if (error instanceof GromaBusyError)
        return Response.json({ code: error.code, message: error.message }, { status: 503 })
      return new Response(error instanceof Error ? error.message : String(error), { status: 400 })
    }
  }

  function eventsResponse(): Response {
    return eventStreamResponse(clients, next => {
      next.enqueue(worldEvent())
      if (workState.workGeneration > 0) next.enqueue(workEvent())
    })
  }

  async function pageResponse(url: URL): Promise<Response> {
    const selected = await payloadFor(url)
    if (selected instanceof Response) return selected
    // Read on every page load, so a change to the themes in config.json shows after a reload.
    const themes = await loadThemes(repositoryRoot, options.themeFiles)
    const workspaceProjects = await options.mount?.readScopeItems?.()
    const delivery = {
      kind: 'live' as const,
      readOnly: options.readOnly,
      hasScan: scannerSession !== undefined,
      hasPluginSettings: scannerSession !== undefined && (!access || (await access.canManagePlugins(repositoryRoot))),
      isCombined: superTree !== undefined,
      workspaceUrl: options.mount?.workspaceUrl,
      workspaceLabel: options.mount?.workspaceLabel,
      ...(workspaceProjects === undefined || workspaceProjects.length === 0 ? {} : { workspaceProjects }),
    }
    return new Response(renderPage({ ...selected, delivery, themes }, url), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  }

  const routes = new Map<string, Route>([
    ['/render.js', rendererResponse],
    ['/revisions.json', async () => Response.json(await readRevisions())],
    ['/world.json', worldResponse],
    ['/code.json', (_request, url) => sourceSelection(url, 'code')],
    ['/source.json', (_request, url) => sourceSelection(url, 'source')],
    ['/task.json', (_request, url) => taskResponse(url, 'item')],
    ['/task-diff.json', (_request, url) => taskResponse(url, 'diff')],
    ['/events', eventsResponse],
  ])

  /** The social preview of one enabled theme, at the path sharing metadata names. */
  async function coverResponse(themeId: string): Promise<Response> {
    const theme = (await loadThemes(repositoryRoot, options.themeFiles)).find(item => item.id === themeId)
    if (theme === undefined) return new Response('Unknown theme', { status: 404 })
    const key = JSON.stringify(theme)
    const cover = covers.get(key) ?? generateCover(map, theme)
    covers.set(key, cover)
    return new Response(await cover, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } })
  }

  /** The shared writes at the path of their verb; each posts the input the CLI builds from its flags. */
  const writeRoutes = new Map<string, (request: Request) => Promise<Response>>([
    ['/add', request => writeResponse(request, writes.add)],
    ['/edit', request => writeResponse(request, writes.edit)],
    ['/remove', request => writeResponse(request, writes.remove)],
    ['/approve', request => writeResponse(request, writes.approve)],
    ['/draw', request => writeResponse(request, writes.storeDrawing)],
    ['/api/assets', request => assetUploadResponse(repositoryRoot, request)],
  ])
  if (scannerSession !== undefined) {
    routes.set('/scan', async request => {
      if (request.method !== 'GET' || !(await canScan(repositoryRoot)))
        return new Response('Scan access denied', { status: 403 })
      return Response.json(scannerSession.scanState(), { headers: { 'Cache-Control': 'no-store' } })
    })
    writeRoutes.set('/scan', async request => {
      if (!(await canScan(repositoryRoot))) return new Response('Scan access denied', { status: 403 })
      try {
        await scannerSession.review(await request.json())
        return Response.json(scannerSession.scanState())
      } catch (error) {
        return new Response(error instanceof Error ? error.message : String(error), { status: 409 })
      }
    })
    routes.set('/plugin-settings', async (_request, url) => {
      const check = url.searchParams.has('updates')
      const settings = await scannerSession.refresh(check)
      return Response.json(check ? await withPluginUpgrades(settings) : settings)
    })
    writeRoutes.set('/plugin-settings', async request => {
      try {
        await scannerSession.change(parsePluginSettingsAction(await request.json()))
        return Response.json(scannerSession.state)
      } catch (error) {
        return new Response(error instanceof Error ? error.message : String(error), { status: 400 })
      }
    })
  }

  async function responseFor(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const path = pathInProject(url, options.mount)
    if (access && superTree) {
      for (const project of superTree.recordProjects) {
        if (!(await access.canRead(project.root))) return new Response('Workspace access changed', { status: 403 })
      }
    }
    if (path === '/scan' && !scannerSession) return new Response('Scan access denied', { status: 403 })
    if (request.method === 'POST' && options.readOnly)
      return new Response('This map is read-only because plugins are missing.', { status: 403 })
    const write = request.method === 'POST' ? writeRoutes.get(path) : undefined
    if (write !== undefined) return write(request)
    if (request.method === 'GET' && path.startsWith('/assets/')) {
      const subroots = superTree?.recordProjects.map(project => project.root) ?? []
      return assetGetResponse(repositoryRoot, path.slice('/assets/'.length), subroots)
    }
    const route = routes.get(path)
    if (route !== undefined) return route(request, url)
    const cover = path.match(/^\/cover-(.+)\.png$/)
    return cover === null ? pageResponse(url) : coverResponse(itemAt(cover, 1))
  }

  publishWork()

  return {
    fetch: responseFor,
    async close() {
      closed = true
      for (const client of clients) {
        try {
          client.close()
        } catch {
          // already closed
        }
      }
      clients.clear()
      await Promise.all([
        workWatch.close(),
        scannerSession?.close(),
        ...[...mounted.values()].map(handle => handle.close()),
        ...architectureWatches.map(watch => watch.close()),
        worldChain,
        workChain,
        revisionRead,
        ...covers.values(),
      ])
    },
  }
}
