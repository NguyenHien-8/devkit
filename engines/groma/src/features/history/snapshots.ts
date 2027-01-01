import { readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { externalAggregate, inside, scanSource, sourceBinding } from '../../../../../shared/external-storage.ts'
import { annotateArchitecture, loadAnnotatedArchitecture } from '../../app/core.ts'
import { requireValue } from '../../shared/require-value.ts'
import { buildArchitectureModel } from '../model/architecture-model.ts'
import { loadArchitecture, savedRecords } from '../okf/architecture-reader.ts'
import { findRecordProject, type ProjectTree } from '../workspaces/project-discovery.ts'
import { loadEffectiveProjectProfile } from '../workspaces/project-profile.ts'
import { superprojectTreeIfConfigured } from '../workspaces/supergraph.ts'
import { compareArchitecture, compareComponents, ownedFiles, type SourceTexts } from './comparison.ts'
import type { GitRevision } from './revisions.ts'
import { changedGitFiles, resolveGitCommit, revisionMarkdown, withGitRevision } from './revisions.ts'

/** A working tree stays in place; a commit is read in an isolated temporary snapshot. */
export function atRevision<T>(
  root: string,
  revision: GitRevision | null,
  read: (root: string) => Promise<T>,
): Promise<T> {
  return revision === null || sourceBinding(root) ? read(root) : withGitRevision(root, revision.id, read)
}

export async function readSnapshot(root: string) {
  const [world, project] = await Promise.all([loadAnnotatedArchitecture(root), loadEffectiveProjectProfile(root)])
  if (project === undefined) throw new Error('No DevKit architecture in this revision')
  return { world, project }
}

// A central workspace keeps its current OKF map while each checkout supplies its own Git snapshot.
export async function withSourceSnapshots<T>(
  root: string,
  revisions: ReadonlyMap<string, string>,
  read: (roots: ReadonlyMap<string, string>) => Promise<T>,
): Promise<T> {
  const roots = new Map<string, string>()
  if (!revisions.size || (!sourceBinding(root) && !externalAggregate(root))) return read(roots)
  const tree = await superprojectTreeIfConfigured(root)
  const pending = [...revisions]
  async function next(): Promise<T> {
    const pair = pending.pop()
    if (!pair) return read(roots)
    const [key, revision] = pair
    const data = key === 'root' ? root : tree && findRecordProject(tree, key)?.root
    if (!data) throw new Error(`Unknown project: ${key}`)
    if (!sourceBinding(data)) return next()
    return withGitRevision(
      scanSource(data),
      revision,
      snapshot => {
        roots.set(data, snapshot)
        return next()
      },
      true,
    )
  }
  return next()
}

function sourceFile(snapshotRoot: string, tree: ProjectTree | undefined, file: string) {
  if (tree !== undefined) {
    const slash = file.indexOf('/')
    if (slash > 0) {
      const key = file.slice(0, slash)
      const slice = findRecordProject(tree, key)
      if (slice !== undefined) return { data: slice.root, relative: file.slice(slash + 1) }
    }
  }
  return { data: snapshotRoot, relative: file }
}

/** Missing files are meaningful deletions; slice-prefixed supergraph paths resolve to their mounted slice root. */
export async function readSourceTexts(
  root: string,
  files: string[],
  sources?: ReadonlyMap<string, string>,
): Promise<SourceTexts> {
  const tree = await superprojectTreeIfConfigured(root)
  return Object.fromEntries(
    await Promise.all(
      files.map(async file => {
        const { data, relative } = sourceFile(root, tree, file)
        if (externalAggregate(data)) return [file, undefined]
        const source = sources?.get(data) ?? scanSource(data)
        try {
          const filename = await realpath(path.join(source, relative))
          if (!inside(await realpath(source), filename)) throw new Error('Source outside checkout')
          return [file, await readFile(filename, 'utf8')]
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [file, undefined]
          throw error
        }
      }),
    ),
  )
}

async function commitId(root: string, ref: string): Promise<string> {
  try {
    return await resolveGitCommit(root, ref, true)
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('\n')[0] : String(error)
    throw new Error(`Cannot resolve ${ref}: ${reason}`)
  }
}

async function componentSnapshot(root: string, commit?: string) {
  const records =
    commit === undefined ? await loadArchitecture(root) : await savedRecords(await revisionMarkdown(root, commit))
  const model = buildArchitectureModel(records.documents)
  const world = annotateArchitecture(records, { model })
  const components = model.elements.filter(element => element.kind === 'component')
  return { world, components }
}

/** Compare HEAD or a chosen commit with the working tree, or two commits in the caller's order. */
export async function readComponentChanges(root: string, from = 'HEAD', to?: string) {
  const source = scanSource(root)
  const start = await commitId(source, from)
  const end = to === undefined ? undefined : await commitId(source, to)
  // External OKF records are branch independent. Attribute both Git endpoints
  // to the same ownership snapshot, never to a map from the source checkout.
  const beforeMap = componentSnapshot(root, source === root ? start : undefined)
  const [changes, before, after] = await Promise.all([
    changedGitFiles(source, start, end),
    beforeMap,
    source === root ? componentSnapshot(root, end) : beforeMap,
  ])
  if (scanSource(root) !== source) throw new Error('Source moved. Reopen the project and retry.')
  const components = compareComponents(before.world, after.world, file => ({
    file,
    status: changes.get(file) ?? 'unchanged',
  }))
  const covered = new Set([...ownedFiles(before.world), ...ownedFiles(after.world)])
  // A requirement or relationship can change without altering the component's summary.
  for (const { id, sourceFilename } of [...before.components, ...after.components]) {
    if (source !== root) continue
    covered.add(sourceFilename)
    const component = requireValue(components[id])
    if (component.status === 'unchanged' && changes.has(sourceFilename)) component.status = 'modified'
  }
  const unowned = [...changes]
    .filter(([file]) => !covered.has(file))
    .map(([file, status]) => ({ file, status }))
    .sort((left, right) => left.file.localeCompare(right.file, 'en'))
  return { components, unowned }
}

/** Read both complete roots while their snapshots exist, including files no longer owned on one side. */
export function readComparison(root: string, from: GitRevision | null, to: GitRevision | null) {
  return atRevision(root, from, beforeRoot =>
    atRevision(root, to, async afterRoot => {
      const [before, after] = await Promise.all([readSnapshot(beforeRoot), readSnapshot(afterRoot)])
      const files = [...new Set([...ownedFiles(before.world), ...ownedFiles(after.world)])]
      const read = (snapshot: string, revision: GitRevision | null) =>
        revision && sourceBinding(snapshot)
          ? withSourceSnapshots(snapshot, new Map([['root', revision.id]]), roots =>
              readSourceTexts(snapshot, files, roots),
            )
          : readSourceTexts(snapshot, files)
      const [oldSources, newSources] = await Promise.all([read(beforeRoot, from), read(afterRoot, to)])
      const { world, components, relationships } = compareArchitecture(
        before.world,
        after.world,
        oldSources,
        newSources,
      )
      return { project: after.project, world, comparison: { from, components, relationships } }
    }),
  )
}
