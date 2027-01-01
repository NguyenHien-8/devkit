import { isDeepStrictEqual } from 'node:util'
import { EMPTY_WORK_SOURCE, type WorkSource } from '@devkit/work-source'
import { taskFileHistory } from '../history/file-renames.ts'
import type { WorkItem, WorkSnapshot } from '../model/types.ts'
import { superprojectTreeIfConfigured } from '../workspaces/supergraph.ts'
import { createSupergraphWorkSource } from './supergraph-work.ts'

export interface WorkSourceSession extends WorkSource {
  reconfigure(): Promise<void>
}

function taskPaths(item: WorkItem) {
  // A root file can have no extension. The map gives exact element IDs priority over file lookups.
  const references = item.references.filter(ref => !ref.includes('://'))
  return [...item.modifiedFiles, ...references]
}

/** Keep path lookup local to a single checkout, before the combined map qualifies task IDs. */
function workFileLinks(root: string) {
  const history = taskFileHistory(root)
  let files = new Set<string>()
  let current = new Map<string, string>()
  async function refresh() {
    // A project may have a saved map but no usable local Git executable.
    const next = await history(files).catch(() => new Map<string, string>())
    const changed = !isDeepStrictEqual(next, current)
    current = next
    return changed
  }
  async function link(work: WorkSnapshot): Promise<WorkSnapshot> {
    files = new Set(work.items.flatMap(taskPaths))
    await refresh()
    if (!current.size) return work
    const items = work.items.map(item => {
      const moves: [string, string][] = []
      for (const file of taskPaths(item)) {
        const to = current.get(file)
        if (to) moves.push([file, to])
      }
      return moves.length ? { ...item, renamedFiles: Object.fromEntries(moves) } : item
    })
    return { ...work, items }
  }
  return { link, refresh }
}

/** DevKit supplies tasks directly. Keep Git rename history local to each repository. */
function singleWorkSourceSession(root: string, source: WorkSource = EMPTY_WORK_SOURCE): WorkSourceSession {
  const files = workFileLinks(root)
  let listener: (() => void) | undefined
  return {
    read: async () => files.link(await source.read()),
    readItem: id => source.readItem(id),
    watch(onChange) {
      listener = onChange
      const subscription = source.watch(onChange)
      return {
        close: async () => {
          listener = undefined
          await subscription.close()
        },
      }
    },
    async reconfigure() {
      if (await files.refresh()) listener?.()
    },
  }
}

export async function workSourceSession(
  root: string,
  supplied?: WorkSource,
  sourceFor?: (root: string) => Promise<WorkSource>,
): Promise<WorkSourceSession> {
  if (supplied !== undefined) return singleWorkSourceSession(root, supplied)
  const tree = await superprojectTreeIfConfigured(root)
  if (tree !== undefined) {
    return createSupergraphWorkSource(tree, async leafRoot =>
      singleWorkSourceSession(leafRoot, await sourceFor?.(leafRoot)),
    )
  }
  return singleWorkSourceSession(root, await sourceFor?.(root))
}
