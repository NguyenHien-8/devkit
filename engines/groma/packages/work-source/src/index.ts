/** Whether the command-line tool a work source reads through is installed, and which version. */
export type WorkSourceReadiness = { status: 'found'; version: string } | { status: 'missing' }

export interface WorkChecklistItem {
  text: string
  checked: boolean
}

export interface WorkComment {
  body: string
  createdAt: string
  author: string
}

export interface WorkItem {
  id: string
  /** Set by a combined map. References and modified files stay local to this project. */
  projectKey?: string
  title: string
  status: string
  assignees: string[]
  references: string[]
  modifiedFiles: string[]
  acceptanceCriteriaCompleted: number
  acceptanceCriteriaCount: number
  updatedAt: string
}

export interface WorkItemDetails {
  id: string
  description: string
  acceptanceCriteria: WorkChecklistItem[]
  definitionOfDone: WorkChecklistItem[]
  implementationPlan: string
  implementationNotes: string
  comments: WorkComment[]
}

export interface WorkSnapshot {
  statuses: string[]
  defaultStatus: string
  items: WorkItem[]
}

export interface WorkSource {
  read(): Promise<WorkSnapshot>
  readItem(id: string): Promise<WorkItemDetails>
  watch(onChange: () => void): { close(): void | Promise<void> }
}

export interface WorkSourcePlugin {
  id: string
  readiness(): Promise<WorkSourceReadiness>
  create(repositoryRoot: string): WorkSource
}

export const EMPTY_WORK_SNAPSHOT: WorkSnapshot = {
  statuses: [],
  defaultStatus: '',
  items: [],
}

export const EMPTY_WORK_SOURCE: WorkSource = {
  read: async () => EMPTY_WORK_SNAPSHOT,
  readItem: async id => {
    throw new Error(`Task not found: ${id}`)
  },
  watch: () => ({ close() {} }),
}

interface SliceWork {
  key: string
  snapshot: WorkSnapshot
  source?: WorkSource
}

export function mergeSupergraphSnapshots(slices: readonly SliceWork[]): {
  snapshot: WorkSnapshot
  owners: Map<string, { source: WorkSource; rawId: string }>
} {
  const owners = new Map<string, { source: WorkSource; rawId: string }>()
  const activeSlices = slices.filter(slice => slice.snapshot.statuses.length > 0)
  const first = activeSlices[0]
  if (!first) return { snapshot: EMPTY_WORK_SNAPSHOT, owners }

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
      if (slice.source) owners.set(id, { source: slice.source, rawId: item.id })
      items.push({ ...item, id, projectKey: slice.key })
    }
  }

  return {
    snapshot: {
      statuses,
      defaultStatus: first.snapshot.defaultStatus,
      items,
    },
    owners,
  }
}
