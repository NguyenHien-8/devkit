import {
  EMPTY_WORK_SNAPSHOT,
  type WorkItem,
  type WorkItemDetails,
  type WorkSnapshot,
  type WorkSource,
} from '@devkit/work-source'

import type { ProjectTree } from '../workspaces/project-discovery.ts'

interface SliceWork {
  key: string
  snapshot: WorkSnapshot
  source: WorkSource
}

function mergeSupergraphSnapshots(
  slices: readonly SliceWork[],
): { snapshot: WorkSnapshot; owners: Map<string, { source: WorkSource; rawId: string }> } {
  const owners = new Map<string, { source: WorkSource; rawId: string }>()
  const activeSlices = slices.filter(slice => slice.snapshot.statuses.length > 0)
  if (activeSlices.length === 0) return { snapshot: EMPTY_WORK_SNAPSHOT, owners }

  const statuses: string[] = []
  const seenStatuses = new Set<string>()
  for (const slice of activeSlices) {
    for (const status of slice.snapshot.statuses) {
      if (!seenStatuses.has(status)) {
        seenStatuses.add(status)
        statuses.push(status)
      }
    }
  }

  const items: WorkItem[] = []
  for (const slice of activeSlices) {
    for (const item of slice.snapshot.items) {
      // Links and open drawers must keep their owner even as other projects add or archive tasks.
      const id = `${slice.key}:${item.id}`
      owners.set(id, { source: slice.source, rawId: item.id })
      items.push({ ...item, id, projectKey: slice.key })
    }
  }

  return {
    snapshot: {
      statuses,
      defaultStatus: activeSlices[0]!.snapshot.defaultStatus,
      items,
    },
    owners,
  }
}

/** Aggregates work snapshots and watches across every mounted project in a superproject tree. */
export async function createSupergraphWorkSource(
  tree: ProjectTree,
  openLeafSource: (root: string) => Promise<WorkSource & { reconfigure: () => Promise<void> }>,
): Promise<WorkSource & { reconfigure: () => Promise<void> }> {
  const targets = [
    ...(tree.hasBundle ? [{ key: 'root', root: tree.root }] : []),
    ...tree.architectureProjects.map(project => ({ key: project.key, root: project.root })),
  ]
  const entries = await Promise.all(targets.map(async target => ({
    key: target.key,
    source: await openLeafSource(target.root),
  })))
  let owners = new Map<string, { source: WorkSource; rawId: string }>()

  return {
    async read(): Promise<WorkSnapshot> {
      const slices = await Promise.all(entries.map(async entry => ({
        key: entry.key,
        source: entry.source,
        snapshot: await entry.source.read().catch(() => EMPTY_WORK_SNAPSHOT),
      })))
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
