import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import type { ReferenceQuery, SavedElement, SavedFlow } from '../../../references.d.ts'
import { GromaFileSystem } from '../../infrastructure/groma-filesystem.ts'
import { isMapping } from '../../shared/values.ts'
import { c4Kind, FLOW_TYPE } from '../okf/okf-profile.ts'
import { sourceIndex } from './source-index.ts'
import type { ArchitectureDocument } from './types.ts'

export function hasArchitecture(root: string): boolean {
  const fs = GromaFileSystem.find(root)
  return !!fs && (fs.exists('config.json') || fs.exists('index.md'))
}

type IndexedElement = SavedElement & { code: { file: string }[] }
interface Snapshot {
  documents: Map<string, { stamp: string; document: ArchitectureDocument }>
  elements: IndexedElement[]
  flows: SavedFlow[]
  index: ReturnType<typeof sourceIndex<IndexedElement>>
}
const snapshots = new WeakMap<object, Snapshot>()

// Keep the host's project-file guard. Partial maps can still resolve readable records.
async function buildSnapshot(fs: GromaFileSystem, query: ReferenceQuery): Promise<Snapshot> {
  const { listMarkdownFiles, parseArchitectureDocument } = await import('../okf/architecture-reader.ts')
  const { buildArchitectureModel } = await import('./architecture-model.ts')
  const previous = query.cacheKey && snapshots.get(query.cacheKey)
  const documents = new Map<string, { stamp: string; document: ArchitectureDocument }>()
  let changed = !previous
  const files = await listMarkdownFiles(fs, '')
  // Bound filesystem work even on a large workspace. A new list detects Git moves and removals.
  async function load(file: string) {
    if (['index.md', 'project.md', 'relationships.md'].includes(file)) return
    const name = fs.sourceFilename(file)
    try {
      const info = await stat(fs.absolute(file), { bigint: true })
      const stamp = [info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':')
      const cached: { stamp: string; document: ArchitectureDocument } | undefined = previous?.documents.get(name)
      if (cached?.stamp === stamp) documents.set(name, cached)
      else {
        changed = true
        documents.set(name, { stamp, document: await parseArchitectureDocument(name, await query.readText(name)) })
      }
    } catch {
      /* Missing or malformed records never block opening a task. */
    }
  }
  for (let start = 0; start < files.length; start += 16) {
    await Promise.all(files.slice(start, start + 16).map(load))
  }
  if (previous && !changed && previous.documents.size === documents.size) return previous
  const elements: (SavedElement & { code: { file: string }[] })[] = []
  const flows: SavedFlow[] = []
  const concepts: ArchitectureDocument[] = []
  for (const file of files) {
    const document = documents.get(fs.sourceFilename(file))?.document
    if (!document) continue
    const { frontmatter: data, body } = document
    const meta = data.groma
    if (!isMapping(meta) || typeof meta.id !== 'string') continue
    const id = meta.id
    const title = typeof data.title === 'string' ? data.title : id
    const description = typeof data.description === 'string' ? data.description : ''
    const record = { id, title, description, body: body.trim() }
    if (data.type === FLOW_TYPE) flows.push(record)
    const kind = c4Kind(data.type)
    if (!kind) continue
    concepts.push(document)
    const code = Array.isArray(meta.code) ? meta.code.filter(ref => typeof ref?.file === 'string') : []
    elements.push({ ...record, kind, status: typeof data.status === 'string' ? data.status : '', files: [], code })
  }
  try {
    const model = buildArchitectureModel(concepts)
    const byId = new Map(model.elements.map(element => [element.id, element]))
    for (const element of elements) element.code = byId.get(element.id)?.code ?? []
  } catch {
    /* An incomplete checkout still has useful local IDs and code references. */
  }
  const owners = new Map<string, string | null>()
  for (const element of elements)
    for (const { file } of element.code) {
      if (owners.has(file) && owners.get(file) !== element.id) owners.set(file, null)
      else owners.set(file, element.id)
    }
  for (const element of elements) element.code = element.code.filter(ref => owners.get(ref.file) !== null)
  return { documents, elements, flows, index: sourceIndex(elements) }
}

export async function queryReferences(query: ReferenceQuery) {
  const ids = new Set(query.ids)
  const paths = new Set(query.sources)
  const empty = { elements: [] as SavedElement[], flows: [] as SavedFlow[] }
  if (!ids.size && !paths.size && !query.modifiedFiles?.length) return empty
  const fs = GromaFileSystem.find(query.root)
  if (!fs) return empty
  const snapshot = await fs.withRead(() => buildSnapshot(fs, query)).catch(() => undefined)
  if (!snapshot) return empty
  if (query.cacheKey) snapshots.set(query.cacheKey, snapshot)
  const { elements, index } = snapshot
  const flows = snapshot.flows.filter(flow => ids.has(flow.id)).map(flow => ({ ...flow }))
  for (const ref of ids) {
    if (index.resolve(ref)?.id === ref || flows.some(flow => flow.id === ref)) paths.delete(ref)
  }
  for (const file of query.modifiedFiles ?? []) paths.add(file)
  const missing = [...paths].filter(
    file => !isAbsolute(file) && !file.split(/[\\/]/).includes('..') && !existsSync(join(query.root, file)),
  )
  if (missing.length && query.renamed) {
    for (const file of await query.renamed(missing)) if (existsSync(join(query.root, file))) paths.add(file)
  }
  const selected: SavedElement[] = []
  for (const { code, ...element } of elements) {
    const files = [
      ...new Set(code.map(ref => ref.file).filter(file => paths.has(file) && index.owner(file)?.id === element.id)),
    ]
    if (ids.has(element.id) || files.length) selected.push({ ...element, files })
  }
  return { elements: selected, flows }
}
