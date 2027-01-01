import type { WorkSource } from '@devkit/work-source'
import { EMPTY_WORK_SNAPSHOT } from '@devkit/work-source'
import type { CliRenderer } from '@opentui/core'
import { createCliRenderer } from '@opentui/core'
import { scanSource } from '../../../../shared/external-storage.ts'
import { listGromaRevisions, readGitRevision } from '../features/history/revisions.ts'
import { atRevision } from '../features/history/snapshots.ts'
import { createScannerSession } from '../features/scanning/runtime/session.ts'
import { mountPluginSettings } from '../features/settings/tui/plugin-settings.ts'
import { placeMap } from '../features/visualization/layout/drafts/lay.ts'
import { readTaskDiff } from '../features/visualization/shared/source/diff.ts'
import { readSource } from '../features/visualization/shared/source/read.ts'
import { readCodeStructure } from '../features/visualization/shared/source/structure.ts'
import type { TerminalViewModel } from '../features/visualization/tui/model.ts'
import type { TerminalViewer } from '../features/visualization/tui/terminal-viewer.ts'
import { mountTerminalViewer } from '../features/visualization/tui/terminal-viewer.ts'
import { workSourceSession } from '../features/work/sources.ts'
import { loadEffectiveProjectProfile } from '../features/workspaces/project-profile.ts'
import { superprojectTreeIfConfigured } from '../features/workspaces/supergraph.ts'
import { watchArchitecture } from '../infrastructure/architecture-watch.ts'
import { loadAnnotatedArchitecture } from './core.ts'

interface StartViewerOptions {
  scan?: boolean
  renderer?: CliRenderer
  workSource?: WorkSource
  workSourceFor?: (root: string) => Promise<WorkSource>
}

/** The architecture, its place on the shared sheet and the project profile, as the terminal viewer reads them. */
export async function loadTerminalModel(repositoryRoot: string): Promise<TerminalViewModel> {
  const model = await loadAnnotatedArchitecture(repositoryRoot)
  return { ...model, sheet: placeMap(model), project: await loadEffectiveProjectProfile(repositoryRoot) }
}

/** The architecture of one commit. It fails when the commit has none, or one that Groma no longer reads. */
async function loadRevision(repositoryRoot: string, revisionId: string): Promise<TerminalViewModel> {
  const source = scanSource(repositoryRoot)
  const revision = await readGitRevision(source, revisionId, source !== repositoryRoot)
  const model = await atRevision(repositoryRoot, revision, loadTerminalModel)
  if (model.project === undefined) throw new Error('No DevKit architecture in this commit')
  return { ...model, revision }
}

export async function startTerminalViewer(
  repositoryRoot: string,
  options: StartViewerOptions = {},
): Promise<TerminalViewer> {
  const workSource = await workSourceSession(repositoryRoot, options.workSource, options.workSourceFor)
  let work = EMPTY_WORK_SNAPSHOT
  let viewer: TerminalViewer
  let map: TerminalViewModel
  /** The commit on the map, or the one that is being read for it. */
  let wantedRevision: string | null = null
  let closed = false
  let publishChain = Promise.resolve()
  const publish = () => {
    const run = publishChain
      .then(async () => {
        if (closed || wantedRevision !== null || map.revision !== undefined) return
        const next = { ...(await loadTerminalModel(repositoryRoot)), pluginSettings: map.pluginSettings }
        if (closed || wantedRevision !== null || map.revision !== undefined) return
        map = next
        viewer.update({ ...map, work })
      })
      .catch(() => {})
    publishChain = run
    return run
  }
  const pullWork = () => {
    const run = workSource
      .read()
      .then(snapshot => {
        if (closed) return
        work = snapshot
        if (map.revision === undefined && wantedRevision === null) viewer.update({ ...map, work })
      })
      .catch(() => {})
    return run
  }
  const readRevision = async (revisionId?: string): Promise<TerminalViewModel | undefined> => {
    const wanted = revisionId ?? null
    wantedRevision = wanted
    try {
      const next = await (revisionId === undefined
        ? loadTerminalModel(repositoryRoot)
        : loadRevision(repositoryRoot, revisionId))
      if (closed || wantedRevision !== wanted) return undefined
      map = { ...next, pluginSettings: map.pluginSettings }
      return { ...map, work: revisionId === undefined ? work : EMPTY_WORK_SNAPSHOT }
    } catch (error) {
      // The map stays at what it shows, so its live updates go on.
      if (wantedRevision === wanted) wantedRevision = map.revision?.id ?? null
      throw error
    }
  }
  const renderer =
    options.renderer ??
    (await createCliRenderer({
      clearOnShutdown: true,
      // A message printed over the map would tear it, such as that of a DevKit watch without a DevKit project.
      consoleMode: 'console-overlay',
      exitOnCtrlC: false,
      screenMode: 'alternate-screen',
      useMouse: true,
    }))
  // The map stands on the terminal's own background, so ask for it while the project is read. The viewer takes the answer.
  void renderer.getPalette().catch(() => {})

  try {
    map = await loadTerminalModel(repositoryRoot)
    const superTree = await superprojectTreeIfConfigured(repositoryRoot)
    viewer = mountTerminalViewer(
      renderer,
      { ...map, work },
      {
        onRefresh: publish,
        openPluginSettings: () =>
          scannerSession === undefined
            ? Promise.resolve()
            : mountPluginSettings(renderer, scannerSession, repositoryRoot),
        readTask: id => workSource.readItem(id),
        readStructure: elementId => readCodeStructure(repositoryRoot, map, map.revision?.id ?? null, elementId),
        readSource: (elementId, file) => readSource(repositoryRoot, map, map.revision?.id ?? null, elementId, file),
        readTaskDiff: async taskId => {
          const item = work.items.find(candidate => candidate.id === taskId)
          if (!item?.modifiedFiles.length) return undefined
          // A checkout without the task's commit still has a readable task record.
          return readTaskDiff(repositoryRoot, item, work, superTree).catch(() => undefined)
        },
        listRevisions: () => listGromaRevisions(repositoryRoot),
        readRevision,
      },
    )
    void pullWork()
    const scannerSession =
      superTree !== undefined
        ? undefined
        : await createScannerSession(repositoryRoot, {
            onPluginsChanged: () => workSource.reconfigure(),
            scan: options.scan,
            onFold: publish,
            onSettings: pluginSettings => {
              map = { ...map, pluginSettings }
              viewer.update({ ...map, work: map.revision === undefined ? work : EMPTY_WORK_SNAPSHOT })
            },
          })
    if (scannerSession !== undefined) {
      map = { ...map, pluginSettings: scannerSession.state }
      viewer.update({ ...map, work })
    }
    const watchTargets = [repositoryRoot, ...(superTree?.recordProjects.map(project => project.root) ?? [])]
    const architectureWatches = await Promise.all(
      watchTargets.map(targetRoot =>
        watchArchitecture(targetRoot, {
          onChange: async () => {
            await workSource.reconfigure()
            await scannerSession?.reconfigure()
            await publish()
          },
        }),
      ),
    )
    const workWatch = workSource.watch(() => {
      void pullWork()
    })
    const stopWatches = async () => {
      closed = true
      await Promise.all([
        workWatch.close(),
        scannerSession?.close(),
        ...architectureWatches.map(watch => watch.close()),
      ])
    }
    return {
      closed: viewer.closed.finally(stopWatches),
      destroy() {
        closed = true
        void stopWatches()
        viewer.destroy()
      },
      refresh: () => viewer.refresh(),
      update: next => viewer.update(next),
    }
  } catch (error) {
    renderer.destroy()
    await renderer.closed
    throw error
  }
}
