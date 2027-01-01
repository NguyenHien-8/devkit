import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { type AcceptInput, acceptPart } from '../../drafts/accept.ts'
import type { ScanSummary } from '../../model/types.ts'
import { normalizeRepositoryPath } from '../../okf/architecture-markdown.ts'
import { rememberArchitectureFindings } from '../../validation/architecture-findings.ts'
import type { ScanBatch, ScanEvent, ScannerRegistry } from '../runtime/registry.ts'
import { type Assignment, type OwnershipReview, reconcileScanObservations } from './scan-reconciler.ts'
import { scanBase, stage } from './scan-storage.ts'

export interface ScanPreview {
  id: string
  added: string[]
  updated: string[]
  removed: string[]
  unassigned: string[]
  conflicts: string[]
  failures: string[]
  targets: OwnershipReview['targets']
  assignments: Assignment[]
}

export interface ScanPlan {
  preview: ScanPreview
  summary: ScanSummary
  accepted?: Awaited<ReturnType<typeof acceptPart>>
  assign(input: Assignment): Promise<ScanPlan>
  apply(authorize?: () => Promise<boolean>): Promise<void>
}

/** Only the preview crosses the HTTP boundary. Approval always refers to these exact server-side bytes. */
async function plan(
  root: string,
  base: Awaited<ReturnType<typeof scanBase>>,
  batch: ScanBatch,
  assignments: Assignment[],
  accept?: AcceptInput,
): Promise<ScanPlan> {
  const { observations, failures } = batch
  const { before, fs, inputs } = base
  const requested = new Set(accept?.found?.map(normalizeRepositoryPath))
  const review: OwnershipReview = {
    requested,
    source: inputs.source,
    incomplete: failures.length > 0,
    assignments,
    removed: [],
    unassigned: [],
    conflicts: [],
    targets: [],
  }
  let accepted: Awaited<ReturnType<typeof acceptPart>> | undefined
  let summary: ScanSummary = { created: 0, refreshed: 0 }
  let after = before
  // Draft acceptance needs complete evidence. An explicit scan can still add healthy ownership.
  const canReconcile = observations.length > 0 && !(accept && review.incomplete)
  if (canReconcile) {
    after = await stage(fs, before, async temporary => {
      summary = await reconcileScanObservations(temporary, observations, review)
      if (accept) accepted = await acceptPart(temporary, accept)
    })
  }
  if (failures.length) summary.scannerFailures = failures.map(({ scanner, message }) => ({ scanner, message }))
  const preview: ScanPreview = {
    id: randomUUID(),
    added: [...after.keys()].filter(file => !before.has(file)).sort(),
    updated: [...after]
      .filter(([file, content]) => before.get(file)?.equals(content) === false)
      .map(([file]) => file)
      .sort(),
    removed: [...before.keys()]
      .filter(file => !after.has(file))
      .concat(review.removed)
      .sort(),
    unassigned: review.unassigned,
    conflicts: [...review.conflicts, ...(summary.evidenceConflicts?.map(item => item.message) ?? [])],
    failures: failures.map(item => item.message),
    targets: review.targets,
    assignments,
  }
  return {
    preview,
    summary,
    accepted,
    async assign(input) {
      const available = new Set(preview.unassigned)
      if (!Array.isArray(input.files) || !input.files.length || !input.files.every(file => available.delete(file))) {
        throw new Error('Select unassigned files from this preview.')
      }
      const files = [...input.files].sort()
      const title = input.title?.trim()
      if (!input.owner && (!title || title.length > 120 || /[\r\n\0]/.test(title)))
        throw new Error('Enter a component title.')
      const assignment = input.owner ? { owner: input.owner, files } : { parent: input.parent, title, files }
      return plan(root, base, batch, [...assignments, assignment])
    },
    async apply(authorize = async () => true) {
      if (failures.length && !canReconcile) throw new Error('Resolve scanner failures before applying.')
      await base.persist(
        after,
        observations.map(item => item.scanner),
        authorize,
      )
      if (!failures.length && review.findings) rememberArchitectureFindings(root, review.findings)
    },
  }
}

// A registry owns the observations for one scanner configuration. Duplicate watcher
// events may reuse them, but an explicit scan always runs the selected plugins.
type ScanBase = Awaited<ReturnType<typeof scanBase>>
const previousInputs = new WeakMap<
  ScannerRegistry,
  Pick<ScanBase, 'inputs' | 'listing'> & { config?: Buffer; events?: string[] }
>()

export async function previewScan(
  root: string,
  registry: ScannerRegistry,
  {
    files,
    progress,
    signal,
    accept,
  }: {
    files?: string[]
    progress?: (event: ScanEvent) => void
    signal?: AbortSignal
    accept?: AcceptInput
  } = {},
) {
  const base = await scanBase(root, registry)
  const stamp = { inputs: base.inputs, listing: base.listing, config: base.before.get('config.json') }
  const previous = previousInputs.get(registry)
  // Two different notifications may arrive after both writes. A partial fold only
  // covers the scanners selected by its own event, even if both snapshots match.
  const unchanged =
    files &&
    previous &&
    isDeepStrictEqual(previous, { ...stamp, events: previous.events === undefined ? undefined : files })
  previousInputs.delete(registry)
  const batch = await registry.collectObservations(root, unchanged ? [] : files, progress, signal, base.listing)
  signal?.throwIfAborted()
  const allowed = new Set(base.inputs.files)
  for (const observation of batch.observations) {
    for (const { file } of observation.files) {
      if (!allowed.has(file)) throw new Error(`Scanner returned an unselected file: ${file}`)
    }
  }
  const result = await plan(root, base, batch, [], accept)
  if (!batch.failures.length && !signal?.aborted) previousInputs.set(registry, { ...stamp, events: files?.slice() })
  return { batch, plan: result }
}
