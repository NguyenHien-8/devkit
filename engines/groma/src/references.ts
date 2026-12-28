import { existsSync } from 'node:fs'
import { isAbsolute, join, posix } from 'node:path'
import type { ReferenceQuery, SavedElement, SavedFlow } from '../references.d.ts'
import { GromaFileSystem } from './groma-filesystem.ts'
import { c4Kind, FLOW_TYPE } from './okf-profile.ts'
import { isMapping } from './values.ts'

export function hasArchitecture(root: string): boolean {
  const fs = GromaFileSystem.find(root)
  return !!fs && (fs.exists('config.json') || fs.exists('index.md'))
}

// Read only requested records unless ownership requires the whole bundle.
// Use the host's guarded file reader so task previews cannot follow links out of the project.
export async function queryReferences(query: ReferenceQuery) {
  const ids = new Set(query.ids)
  const paths = new Set(query.sources)
  const elements: SavedElement[] = []
  const flows: SavedFlow[] = []
  if (!ids.size && !paths.size) return { elements, flows }
  const fs = GromaFileSystem.find(query.root)
  if (!fs) return { elements, flows }
  const { listMarkdownFiles, parseArchitectureDocument } = await import('./architecture-reader.ts')
  await fs.withRead(async () => {
    elements.length = flows.length = 0
    for (const file of await listMarkdownFiles(fs, '')) {
      if (file === 'index.md' || file === 'project.md' || file === 'relationships.md') continue
      if (!paths.size && !ids.has(posix.basename(file, '.md')) && !ids.has(posix.basename(posix.dirname(file)))) continue
      const name = fs.sourceFilename(file)
      try {
        const { frontmatter: data, body } = await parseArchitectureDocument(name, await query.readText(name))
        const meta = data.groma
        if (!isMapping(meta) || typeof meta.id !== 'string') continue
        const id = meta.id
        const title = typeof data.title === 'string' ? data.title : id
        const description = typeof data.description === 'string' ? data.description : ''
        const record = { id, title, description, body: body.trim() }
        const kind = c4Kind(data.type)
        if (data.type === FLOW_TYPE && ids.has(id)) flows.push(record)
        if (!kind || (!paths.size && !ids.has(id))) continue
        const files = new Set<string>()
        if (paths.size && Array.isArray(meta.code)) {
          for (const ref of meta.code) if (typeof ref?.file === 'string') files.add(ref.file)
        }
        elements.push({ ...record, kind, status: typeof data.status === 'string' ? data.status : '', files: [...files] })
      } catch {
        // An unreadable record must not prevent opening a task.
      }
    }
  })
  const known = new Set(elements.map(element => element.id))
  const missing = [...paths].filter(file => !known.has(file) && !isAbsolute(file)
    && !file.split(/[\\/]/).includes('..') && !existsSync(join(query.root, file)))
  if (missing.length && query.renamed) {
    for (const file of await query.renamed(missing)) if (existsSync(join(query.root, file))) paths.add(file)
  }
  for (const element of elements) element.files = element.files.filter(file => paths.has(file))
  return { elements: elements.filter(element => ids.has(element.id) || element.files.length), flows }
}
