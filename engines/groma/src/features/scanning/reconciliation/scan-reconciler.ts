import { existsSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { ScanFile, ScanObservation, ScanRoot } from '@groma/scanner'
import { scanSource } from '../../../../../../shared/external-storage.ts'
import { architectureElementPath, isExternalPath } from '../../../infrastructure/architecture-path.ts'
import { GromaFileSystem } from '../../../infrastructure/groma-filesystem.ts'
import { isReservedId, kebabCase } from '../../../shared/naming.ts'
import { requireValue } from '../../../shared/require-value.ts'
import { completeContainerPlacement } from '../../authoring/curate.ts'
import { buildPlannedSystem } from '../../drafts/accept.ts'
import type {
  ArchitectureDocument,
  ArchitectureFinding,
  C4Kind,
  CodeReference,
  ScanSummary,
} from '../../model/types.ts'
import { renderArchitectureDocument, upsertCode, writeDocument } from '../../okf/markdown-emitter.ts'
import { c4Kind, requireGromaMapping } from '../../okf/okf-profile.ts'
import { takenIds } from '../../okf/record-ids.ts'
import { refreshDerivedRelationships } from '../../relationships/relationship-inference.ts'
import { prepareArchitectureFindings, rememberArchitectureFindings } from '../../validation/architecture-findings.ts'
import { loadProjectProfile } from '../../workspaces/project-profile.ts'
import { componentNames } from './scan-component-naming.ts'
import { entryPointPlacements, runtimeEntry } from './scan-entrypoints.ts'
import { prepareScanArchitecture } from './scan-renames.ts'
import { sourceUnitGroups } from './scan-source-units.ts'

export function readCode(value: unknown): CodeReference[] {
  if (!Array.isArray(value)) return []
  return value.map(entry => {
    const reference = entry as CodeReference
    return {
      scanner: reference.scanner,
      file: reference.file,
      ...(Object.hasOwn(reference, 'symbol') ? { symbol: reference.symbol } : {}),
    }
  })
}

function codeFileKey(scanner: string, file: string): string {
  return `${scanner}\0${file}`
}

export interface WorldRecord {
  id: string
  title: string
  kind: C4Kind
  parent?: string | null
  sourceFilename: string
  code: CodeReference[]
}

export interface World {
  byId: Map<string, WorldRecord>
  byCodeFile: Map<string, WorldRecord>
  /** Every id in use when the scan starts, also the ones of flows, groups, drafts and the parts that drafts plan. */
  takenIds: ReadonlySet<string>
}

function worldRecord(document: ArchitectureDocument): WorldRecord | undefined {
  const kind = c4Kind(document.frontmatter.type)
  if (kind === undefined) return undefined
  const groma = requireGromaMapping(document.frontmatter, document.sourceFilename)
  const { id, parent } = groma
  if (typeof id !== 'string') return undefined
  if (parent !== undefined && parent !== null && typeof parent !== 'string') return undefined
  return {
    id,
    title: String(document.frontmatter.title),
    kind,
    parent,
    sourceFilename: document.sourceFilename,
    code: readCode(groma.code),
  }
}

function indexWorld(documents: readonly ArchitectureDocument[], takenIds: ReadonlySet<string>): World {
  const world: World = { byId: new Map(), byCodeFile: new Map(), takenIds }
  for (const document of documents) {
    const record = worldRecord(document)
    if (record === undefined) continue
    world.byId.set(record.id, record)
    for (const reference of record.code) {
      world.byCodeFile.set(reference.file, record)
    }
  }
  return world
}

/** The IDs a record of this name may take, in order: plain, qualified by its parent, then numbered. */
function candidateId(name: string, parent: WorldRecord | undefined, index: number): string {
  const base = kebabCase(name) || 'source'
  if (index === 0) return base
  const qualified = `${parent?.id ?? 'source'}-${base}`
  return index === 1 ? qualified : `${qualified}-${index}`
}

function isFree(world: World, id: string): boolean {
  return !world.byId.has(id) && !world.takenIds.has(id) && !isReservedId(id)
}

/** The first candidate ID no record holds. */
function availableId(world: World, name: string, parent?: WorldRecord): string {
  let index = 0
  while (!isFree(world, candidateId(name, parent, index))) index += 1
  return candidateId(name, parent, index)
}

interface RecordInput {
  kind: C4Kind
  id?: string
  name: string
  parent?: WorldRecord
  code?: CodeReference[]
}

/** Reserve identity in scan order; inferred entry placement can complete it before its first write. */
function reserveRecord(repositoryRoot: string, world: World, input: RecordInput): WorldRecord {
  const id = input.id ?? availableId(world, input.name, input.parent)
  const name = input.name
  const record: WorldRecord = {
    id,
    title: name,
    kind: input.kind,
    parent: input.parent?.id,
    sourceFilename: architectureElementPath({
      root: GromaFileSystem.open(repositoryRoot).sourceFilename(),
      kind: input.kind,
      id,
      parentSourceFilename: input.parent?.sourceFilename,
    }),
    code: input.code ?? [],
  }
  world.byId.set(id, record)
  for (const reference of record.code) {
    world.byCodeFile.set(reference.file, record)
  }
  return record
}

async function writeRecord(repositoryRoot: string, record: WorldRecord): Promise<void> {
  await writeDocument(
    repositoryRoot,
    record.sourceFilename,
    renderArchitectureDocument({
      id: record.id,
      kind: record.kind,
      parent: record.parent,
      name: record.title,
      overview: '',
      code: record.code,
    }),
  )
}

async function createRecord(repositoryRoot: string, world: World, input: RecordInput): Promise<WorldRecord> {
  const record = reserveRecord(repositoryRoot, world, input)
  await writeRecord(repositoryRoot, record)
  return record
}

function refreshedReference(reference: CodeReference, evidence: ScanFile): CodeReference {
  const exact = evidence.symbols.find(symbol => symbol.id === reference.symbol || symbol.name === reference.symbol)
  const symbol = exact ?? (evidence.symbols.length === 1 ? evidence.symbols[0] : undefined)
  return {
    scanner: reference.scanner,
    file: reference.file,
    ...(symbol === undefined ? {} : { symbol: symbol.name }),
  }
}

async function refreshCuratedCode(
  repositoryRoot: string,
  world: World,
  observations: ScanObservation[],
  summary: ScanSummary,
  protectedFiles: ReadonlySet<string>,
  source: string,
  review?: OwnershipReview,
): Promise<void> {
  const evidence = new Map<string, ScanFile>()
  const activeScanners = new Set(observations.map(observation => observation.scanner.id))
  for (const observation of observations) {
    for (const file of observation.files) {
      evidence.set(codeFileKey(observation.scanner.id, file.file), file)
    }
  }

  const records = [...new Set(world.byCodeFile.values())]
  for (const record of records) {
    let touched = false
    const code = record.code.flatMap(reference => {
      const found = evidence.get(codeFileKey(reference.scanner, reference.file))
      if (found !== undefined) {
        touched = true
        return [review ? reference : refreshedReference(reference, found)]
      }
      const missing =
        !protectedFiles.has(reference.file) &&
        activeScanners.has(reference.scanner) &&
        !existsSync(path.join(source, reference.file))
      if (missing) {
        touched = true
        review?.removed.push(`${record.id}: ${reference.file} (${reference.scanner})`)
      }
      return missing ? [] : [reference]
    })
    if (!touched) continue
    const changed = !isDeepStrictEqual(record.code, code)
    record.code = code
    if (changed) await upsertCode(repositoryRoot, record.sourceFilename, record.code)
    summary.refreshed += 1
  }
}

function onlyRecord(records: WorldRecord[]): WorldRecord | undefined {
  return records.every(record => record === records[0]) ? records[0] : undefined
}

function sourceParents(world: World, observation: ScanObservation, root: ScanRoot): WorldRecord[] {
  return observation.files.flatMap(file => {
    if (!file.roots.includes(root.id)) return []
    const owner = world.byCodeFile.get(file.file)
    if (owner?.kind === 'container' || owner?.kind === 'system') return [owner]
    const parent = owner?.parent === undefined ? undefined : world.byId.get(owner.parent ?? '')
    return parent === undefined ? [] : [parent]
  })
}

function systemFor(world: World, container?: WorldRecord): WorldRecord | undefined {
  if (container?.kind === 'system') return container
  if (container?.parent === undefined || container.parent === null) return undefined
  const system = world.byId.get(container.parent)
  return system?.kind === 'system' ? system : undefined
}

/** Conflicting containers can establish their common system, never a winning container. */
function commonParent(world: World, parents: WorldRecord[]): WorldRecord | undefined {
  return onlyRecord(parents) ?? onlyRecord(parents.flatMap(parent => systemFor(world, parent) ?? []))
}

function internalSystems(world: World): WorldRecord[] {
  return [...world.byId.values()].filter(record => record.kind === 'system' && !isExternalPath(record.sourceFilename))
}

/** The record availableId named for this name and parent: its candidates up to the first free one. */
function existingChild(world: World, kind: C4Kind, name: string, parent?: WorldRecord): WorldRecord | undefined {
  for (let index = 0; ; index += 1) {
    const id = candidateId(name, parent, index)
    if (isFree(world, id)) return undefined
    const record = world.byId.get(id)
    if (record?.kind === kind && record.parent === parent?.id) return record
  }
}

async function createInitialSystem(
  repositoryRoot: string,
  world: World,
  observations: ScanObservation[],
  summary: ScanSummary,
): Promise<void> {
  if (internalSystems(world).length > 0 || !observations.some(observation => observation.files.length > 0)) return
  summary.created += 1
  const planned = await buildPlannedSystem(repositoryRoot)
  if (planned !== undefined) {
    const { id, title, sourceFilename } = planned
    world.byId.set(id, { id, title, kind: 'system', sourceFilename, code: [] })
    return
  }
  // loadArchitecture has already validated the required project profile.
  const project = requireValue(await loadProjectProfile(repositoryRoot))
  await createRecord(repositoryRoot, world, { kind: 'system', name: project.title })
}

function scanReference(observation: ScanObservation, file: ScanFile): CodeReference {
  const symbol = file.symbols.length === 1 ? file.symbols[0]?.name : undefined
  return {
    scanner: observation.scanner.id,
    file: file.file,
    ...(symbol === undefined ? {} : { symbol }),
  }
}

interface FileCandidate {
  file: string
  parents: WorldRecord[]
  references: CodeReference[]
  owner?: WorldRecord
}

function associateCandidates(candidates: Map<string, FileCandidate>, observations: ScanObservation[], world: World) {
  const { units, diagnostics } = sourceUnitGroups(observations, world.byCodeFile)
  for (const { unit, owner } of units) {
    const members = unit.files.map(file => candidates.get(file))
    const primary = candidates.get(unit.primary)
    if (!primary || !members.every(member => member !== undefined)) continue
    const references = members.flatMap(member => member.references)
    for (const file of unit.files) candidates.delete(file)
    candidates.set(unit.primary, {
      ...primary,
      parents: members.flatMap(member => member.parents),
      references,
      owner,
    })
  }
  return diagnostics
}

function collectFiles(
  candidates: Map<string, FileCandidate>,
  observation: ScanObservation,
  placements: Map<string, WorldRecord[]>,
): void {
  for (const file of observation.files) {
    const candidate = candidates.get(file.file) ?? { file: file.file, parents: [], references: [] }
    candidate.parents.push(...file.roots.flatMap(id => placements.get(id) ?? []))
    const reference = scanReference(observation, file)
    if (!candidate.references.some(item => item.scanner === reference.scanner)) candidate.references.push(reference)
    candidates.set(file.file, candidate)
  }
}

function requirePlacement(file: string, parent: WorldRecord | undefined): WorldRecord {
  if (parent === undefined)
    throw new Error(`Cannot determine a system for ${file}; existing systems do not establish its ownership`)
  return parent
}

async function reconcileFiles(
  repositoryRoot: string,
  world: World,
  candidates: Map<string, FileCandidate>,
  entryMemberFiles: ReadonlySet<string>,
  review?: OwnershipReview,
): Promise<WorldRecord[]> {
  const unowned: Array<FileCandidate & { parent: WorldRecord }> = []
  for (const candidate of [...candidates.values()].sort((a, b) => a.file.localeCompare(b.file))) {
    const parent = commonParent(world, candidate.parents)
    const owner = candidate.owner ?? world.byCodeFile.get(candidate.file)
    if (owner === undefined) {
      if (
        review &&
        (!parent ||
          (!review.requested?.has(candidate.file) &&
            !entryMemberFiles.has(candidate.file) &&
            new Set(candidate.references.map(reference => reference.file)).size === 1))
      ) {
        review.unassigned.push(candidate.file)
        if (!parent) review.conflicts.push(`Ambiguous parent for ${candidate.file}`)
        continue
      }
      // New execution members need entry inference, not a helper's inherited container.
      const initialParent = candidate.references.some(reference => entryMemberFiles.has(reference.file))
        ? systemFor(world, parent)
        : parent
      unowned.push({ ...candidate, parent: requirePlacement(candidate.file, initialParent) })
      continue
    }
    await attachMissingReferences(repositoryRoot, world, owner, candidate.references)
  }
  const names = componentNames(
    unowned.map(candidate => ({
      file: candidate.file,
      parent: candidate.parent.id,
    })),
    new Set([...world.takenIds, ...[...world.byId.values()].flatMap(record => [record.id, kebabCase(record.title)])]),
  )
  return unowned.map(candidate =>
    reserveRecord(repositoryRoot, world, {
      kind: 'component',
      ...requireValue(names.get(candidate.file)),
      parent: candidate.parent,
      code: candidate.references.sort((a, b) => a.scanner.localeCompare(b.scanner)),
    }),
  )
}

async function attachMissingReferences(
  repositoryRoot: string,
  world: World,
  owner: WorldRecord,
  references: CodeReference[],
) {
  const additions = references.filter(
    ref => !owner.code.some(item => item.file === ref.file && item.scanner === ref.scanner),
  )
  if (!additions.length) return
  for (const ref of additions) world.byCodeFile.set(ref.file, owner)
  owner.code.push(...additions)
  owner.code.sort((a, b) => a.file.localeCompare(b.file) || a.scanner.localeCompare(b.scanner))
  await upsertCode(repositoryRoot, owner.sourceFilename, owner.code)
}

function sourceRootGroups(observation: ScanObservation): Map<ScanRoot, ScanRoot[]> {
  const byId = new Map(observation.roots.map(root => [root.id, root]))
  const memberships = new Set(observation.files.flatMap(file => file.roots))
  const groups = new Map<ScanRoot, ScanRoot[]>()
  for (const root of observation.roots.filter(root => memberships.has(root.id))) {
    let top = root
    while (top.parent !== undefined) top = requireValue(byId.get(top.parent))
    const members = groups.get(top) ?? []
    members.push(root)
    groups.set(top, members)
  }
  return groups
}

function namedPlacement(world: World, root: ScanRoot, system: WorldRecord | undefined): WorldRecord[] {
  if (system === undefined) return []
  return [existingChild(world, 'container', root.name, system) ?? system]
}

function observationPlacements(world: World, observation: ScanObservation): Map<string, WorldRecord[]> {
  const placements = new Map<string, WorldRecord[]>()
  for (const [top, roots] of sourceRootGroups(observation)) {
    const parents = new Map(roots.map(root => [root.id, sourceParents(world, observation, root)]))
    const systems = [...parents.values()].flat().flatMap(parent => systemFor(world, parent) ?? [])
    const system =
      systems.length > 0
        ? onlyRecord(systems)
        : (existingChild(world, 'system', top.name) ?? onlyRecord(internalSystems(world)))
    for (const root of roots) {
      // Source groups can reuse an established boundary, but cannot establish a new one.
      const known = requireValue(parents.get(root.id))
      placements.set(root.id, known.length > 0 ? known : namedPlacement(world, root, system))
    }
  }
  return placements
}

async function placeEntries(
  repositoryRoot: string,
  world: World,
  observations: ScanObservation[],
  summary: ScanSummary,
  pending: WorldRecord[],
  preserveParents: boolean,
): Promise<void> {
  const parents = new Map<string, string>()
  const newIds = new Set(pending.map(record => record.id))
  for (const placement of entryPointPlacements(world, observations)) {
    if (preserveParents && !placement.components.some(item => newIds.has(item.id))) continue
    const container =
      placement.container ??
      (await createRecord(repositoryRoot, world, {
        kind: 'container',
        name: placement.name,
        parent: placement.system,
      }))
    if (!placement.container) summary.created += 1
    for (const component of placement.components) {
      if (!newIds.has(component.id)) {
        if (!preserveParents) parents.set(component.id, container.id)
        continue
      }
      component.parent = container.id
      component.sourceFilename = architectureElementPath({
        root: GromaFileSystem.open(repositoryRoot).sourceFilename(),
        kind: component.kind,
        id: component.id,
        parentSourceFilename: container.sourceFilename,
      })
    }
  }
  for (let offset = 0; offset < pending.length; offset += 16) {
    await Promise.all(pending.slice(offset, offset + 16).map(record => writeRecord(repositoryRoot, record)))
  }
  summary.created += pending.length
  await completeContainerPlacement(repositoryRoot, parents)
}

export interface Assignment {
  files: string[]
  owner?: string
  title?: string
  parent?: string
}

export interface OwnershipReview {
  source: string
  incomplete: boolean
  requested?: Set<string>
  removed: string[]
  assignments: Assignment[]
  unassigned: string[]
  conflicts: string[]
  targets: { id: string; title: string; kind: C4Kind }[]
  findings?: readonly ArchitectureFinding[]
}

async function assignFiles(
  root: string,
  world: World,
  candidates: Map<string, FileCandidate>,
  review: OwnershipReview,
  summary: ScanSummary,
) {
  for (const assignment of review.assignments) {
    const files = assignment.files.map(file => {
      const candidate = candidates.get(file)
      if (!candidate || candidate.owner || world.byCodeFile.has(file))
        throw new Error('Select unassigned source files only.')
      candidates.delete(file)
      return candidate
    })
    const target = world.byId.get(assignment.owner ?? assignment.parent ?? '')
    if (!target || isExternalPath(target.sourceFilename)) throw new Error('Choose an internal owner.')
    const references = files.flatMap(file => file.references)
    if (assignment.owner && target.kind === 'component') {
      await attachMissingReferences(root, world, target, references)
    } else if (assignment.title && (target.kind === 'system' || target.kind === 'container')) {
      await createRecord(root, world, { kind: 'component', parent: target, name: assignment.title, code: references })
      summary.created++
    } else throw new Error('Choose a component or a parent and title.')
  }
  for (const { id, title, kind, sourceFilename } of world.byId.values()) {
    if (!isExternalPath(sourceFilename) && ['component', 'container', 'system'].includes(kind))
      review.targets.push({ id, title, kind })
  }
}

export async function reconcileScanObservations(
  repositoryRoot: string,
  observations: ScanObservation[],
  review?: OwnershipReview,
): Promise<ScanSummary> {
  return GromaFileSystem.open(repositoryRoot).withAccess(async () => {
    const summary: ScanSummary = { created: 0, refreshed: 0 }
    if (!observations.length) return summary
    const { records, model, protectedFiles } = await prepareScanArchitecture(
      repositoryRoot,
      observations,
      review?.source,
      review?.incomplete,
    )
    const world = indexWorld(records.documents, new Set(takenIds(records, model).keys()))
    const findingsJob = prepareArchitectureFindings(observations)
    try {
      const diagnostics = observations.flatMap(observation =>
        observation.diagnostics.map(diagnostic => ({
          scanner: observation.scanner,
          diagnostic,
        })),
      )
      if (diagnostics.length > 0) summary.scannerDiagnostics = diagnostics
      // Incomplete evidence cannot justify removing code, renaming it or replacing derived edges.
      if (!review?.incomplete) {
        const source = review?.source ?? scanSource(repositoryRoot)
        await refreshCuratedCode(repositoryRoot, world, observations, summary, protectedFiles, source, review)
      }
      await createInitialSystem(repositoryRoot, world, observations, summary)
      const candidates = new Map<string, FileCandidate>()
      for (const observation of observations) {
        const placements = observationPlacements(world, observation)
        collectFiles(candidates, observation, placements)
      }
      const unitConflicts = associateCandidates(candidates, observations, world)
      if (review) await assignFiles(repositoryRoot, world, candidates, review, summary)
      const entryMemberFiles = new Set(
        observations.flatMap(
          observation =>
            observation.entryPoints?.flatMap(entry =>
              review ? (runtimeEntry(entry.file, entry.declaration) ? [entry.file] : []) : entry.files,
            ) ?? [],
        ),
      )
      const pending = await reconcileFiles(repositoryRoot, world, candidates, entryMemberFiles, review)
      await placeEntries(repositoryRoot, world, observations, summary, pending, !!review)
      const owners = new Map<string, string>()
      for (const record of world.byId.values()) {
        for (const reference of record.code) owners.set(reference.file, record.id)
      }
      const conflicts = review?.incomplete
        ? unitConflicts
        : [...unitConflicts, ...(await refreshDerivedRelationships(repositoryRoot, observations))]
      if (conflicts.length > 0) summary.evidenceConflicts = conflicts
      const findings = await findingsJob.complete(owners)
      if (review) review.findings = findings
      else rememberArchitectureFindings(repositoryRoot, findings)
      if (findings.length > 0) summary.findings = findings.length
      return summary
    } finally {
      await findingsJob.close()
    }
  })
}
