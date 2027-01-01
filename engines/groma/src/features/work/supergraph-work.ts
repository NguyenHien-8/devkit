import {
  EMPTY_WORK_SNAPSHOT,
  mergeSupergraphSnapshots,
  type WorkItemDetails,
  type WorkSnapshot,
  type WorkSource,
} from '@devkit/work-source'

import type { ProjectTree } from '../workspaces/project-discovery.ts'

/** Aggregates work snapshots and watches across every mounted project in a superproject tree. */
export async function createSupergraphWorkSource(
  tree: ProjectTree,
  openLeafSource: (root: string) => Promise<WorkSource & { reconfigure: () => Promise<void> }>,
): Promise<WorkSource & { reconfigure: () => Promise<void> }> {
  const targets = [
    ...(tree.hasBundle ? [{ key: 'root', root: tree.root }] : []),
    ...tree.architectureProjects.map(project => ({ key: project.key, root: project.root })),
  ]
  const entries = await Promise.all(
    targets.map(async target => ({
      key: target.key,
      source: await openLeafSource(target.root),
    })),
  )
  let owners = new Map<string, { source: WorkSource; rawId: string }>()

  return {
    async read(): Promise<WorkSnapshot> {
      const slices = await Promise.all(
        entries.map(async entry => ({
          key: entry.key,
          source: entry.source,
          snapshot: await entry.source.read().catch(() => EMPTY_WORK_SNAPSHOT),
        })),
      )
      const merged = mergeSupergraphSnapshots(slices)
      owners = merged.owners
      return merged.snapshot
    },
    async readItem(id: string): Promise<WorkItemDetails> {
      const found = owners.get(id)
      if (found === undefined) throw new Error(`Task ${id} not found`)
      const details = await found.source.readItem(found.rawId)
      return { ...details, id }
    },
    watch(onChange: () => void) {
      const subscriptions = entries.map(entry => entry.source.watch(onChange))
      return {
        async close() {
          await Promise.all(subscriptions.map(sub => sub.close()))
        },
      }
    },
    async reconfigure(): Promise<void> {
      await Promise.all(entries.map(entry => entry.source.reconfigure()))
    },
  }
}
