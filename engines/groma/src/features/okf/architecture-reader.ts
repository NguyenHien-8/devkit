import path from 'node:path'
import { parseFrontmatter } from 'comark/plugins/frontmatter'
import { relativeToGromaRoot } from '../../infrastructure/architecture-location.ts'
import { isReservedDocument } from '../../infrastructure/architecture-path.ts'
import { GromaFileSystem, requireOkfIndex } from '../../infrastructure/groma-filesystem.ts'
import { requireValue } from '../../shared/require-value.ts'
import { deepFreeze } from '../../shared/values.ts'
import type { ArchitectureDocument, ArchitectureRecords, DraftRecord, FilesystemAccessHandler } from '../model/types.ts'
import { parseArchitectureMarkdown } from './architecture-markdown.ts'
import {
  c4Kind,
  FLOW_TYPE,
  GROUP_TYPE,
  isConcept,
  requireConceptType,
  requireProjectMetadata,
  requireProjectOverview,
} from './okf-profile.ts'

export class ArchitectureReadError extends Error {
  readonly sourceFilename: string
  readonly stage: 'read' | 'parse' | 'serialize'

  constructor(sourceFilename: string, stage: 'read' | 'parse' | 'serialize', cause: unknown) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    const message =
      stage === 'parse'
        ? `Comark could not parse ${sourceFilename}: ${detail}`
        : stage === 'read'
          ? `Could not read architecture Markdown ${sourceFilename}: ${detail}`
          : `Could not serialize Comark data for ${sourceFilename}: ${detail}`

    super(message, { cause })
    this.name = 'ArchitectureReadError'
    this.sourceFilename = sourceFilename
    this.stage = stage
  }
}

function recordFilesystemAccess(
  onFilesystemAccess: FilesystemAccessHandler | undefined,
  operation: 'read-directory' | 'read-file',
  filename: string,
) {
  onFilesystemAccess?.({ operation, filename })
}

export async function listMarkdownFiles(
  filesystem: GromaFileSystem,
  directory: string,
  onFilesystemAccess?: FilesystemAccessHandler,
): Promise<string[]> {
  recordFilesystemAccess(onFilesystemAccess, 'read-directory', filesystem.absolute(directory))
  const entries = await filesystem.list(directory)
  const files: string[] = []

  for (const entry of entries) {
    const entryPath = path.posix.join(directory, entry.name)

    if (entry.isDirectory()) {
      // Assets are no records, and readDraftRecords reads the drafts.
      if (entryPath === 'assets' || entryPath === 'drafts') continue
      files.push(...(await listMarkdownFiles(filesystem, entryPath, onFilesystemAccess)))
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(entryPath)
    }
  }

  return files.sort()
}

/** The root documents describe the bundle, project, and superproject relationships, never an element. */
const rootDocuments = new Set(['index.md', 'project.md', 'relationships.md'])

async function readMarkdown(
  filesystem: GromaFileSystem,
  relativeFilename: string,
  onFilesystemAccess?: FilesystemAccessHandler,
): Promise<string> {
  try {
    recordFilesystemAccess(onFilesystemAccess, 'read-file', filesystem.absolute(relativeFilename))
    return await filesystem.read(relativeFilename)
  } catch (error) {
    throw new ArchitectureReadError(filesystem.sourceFilename(relativeFilename), 'read', error)
  }
}

/** Other Markdown beside the pages, such as a README, is no draft. A page whose frontmatter cannot be read is one, and says so. */
function isDraftPage({ markdown }: DraftRecord): boolean {
  try {
    return isConcept(parseFrontmatter(markdown).data)
  } catch {
    return true
  }
}

/** The draft pages as text. src/features/drafts/page.ts takes them apart, so a mistake in one never stops the other records. */
export async function readDraftRecords(
  filesystem: GromaFileSystem,
  onFilesystemAccess?: FilesystemAccessHandler,
): Promise<DraftRecord[]> {
  if (!filesystem.exists('drafts')) return []
  const filenames = await listMarkdownFiles(filesystem, 'drafts', onFilesystemAccess)
  const records = await Promise.all(
    filenames
      .filter(filename => !isReservedDocument(filename))
      .map(async filename => ({
        sourceFilename: filesystem.sourceFilename(filename),
        markdown: await readMarkdown(filesystem, filename, onFilesystemAccess),
      })),
  )
  return records.filter(isDraftPage)
}

async function parseDocument(
  filesystem: GromaFileSystem,
  relativeFilename: string,
  onFilesystemAccess?: FilesystemAccessHandler,
): Promise<ArchitectureDocument> {
  const sourceFilename = filesystem.sourceFilename(relativeFilename)
  const source = await readMarkdown(filesystem, relativeFilename, onFilesystemAccess)
  return parseArchitectureDocument(sourceFilename, source)
}

export async function parseArchitectureDocument(sourceFilename: string, source: string): Promise<ArchitectureDocument> {
  let tree: Awaited<ReturnType<typeof parseArchitectureMarkdown>>
  try {
    tree = await parseArchitectureMarkdown(source)
  } catch (error) {
    throw new ArchitectureReadError(sourceFilename, 'parse', error)
  }

  try {
    const { content } = parseFrontmatter(source)
    return deepFreeze(
      JSON.parse(
        JSON.stringify({
          sourceFilename,
          body: content,
          nodes: tree.nodes,
          frontmatter: tree.frontmatter,
        }),
      ) as ArchitectureDocument,
    )
  } catch (error) {
    throw new ArchitectureReadError(sourceFilename, 'serialize', error)
  }
}

async function requireGromaPackage(
  filesystem: GromaFileSystem,
  onFilesystemAccess?: FilesystemAccessHandler,
): Promise<void> {
  await parseDocument(filesystem, 'index.md', onFilesystemAccess)
  const project = await parseDocument(filesystem, 'project.md', onFilesystemAccess)
  requireProjectMetadata(project.frontmatter, project.sourceFilename)
  requireProjectOverview(project.nodes, project.body, project.sourceFilename)
}

/** Read the complete architecture tree from one consistent version of the project. */
export async function loadArchitecture(
  repositoryRoot: string,
  options: { onFilesystemAccess?: FilesystemAccessHandler } = {},
): Promise<ArchitectureRecords> {
  const filesystem = GromaFileSystem.open(repositoryRoot)
  return filesystem.withRead(async () => deepFreeze(await readArchitecture(filesystem, options.onFilesystemAccess)))
}

async function readArchitecture(
  filesystem: GromaFileSystem,
  onFilesystemAccess?: FilesystemAccessHandler,
): Promise<ArchitectureRecords> {
  await requireGromaPackage(filesystem, onFilesystemAccess)
  const filenames = (await listMarkdownFiles(filesystem, '', onFilesystemAccess)).filter(isRecord)
  const parsed = await Promise.all(filenames.map(filename => parseDocument(filesystem, filename, onFilesystemAccess)))
  return groupRecords(parsed, await readDraftRecords(filesystem, onFilesystemAccess))
}

function isRecord(filename: string): boolean {
  return !rootDocuments.has(filename) && !isReservedDocument(filename)
}

/** The same records from the Markdown saved in a commit, with draft pages kept as text. */
export async function savedRecords(markdown: ReadonlyMap<string, string>): Promise<ArchitectureRecords> {
  if (markdown.size) {
    const index = [...markdown.keys()].find(file => relativeToGromaRoot(file) === 'index.md')
    if (!index) throw new Error('Missing OKF index in revision')
    requireOkfIndex(requireValue(markdown.get(index)), index)
  }
  const documents: Promise<ArchitectureDocument>[] = []
  const drafts: DraftRecord[] = []
  for (const [sourceFilename, source] of markdown) {
    const filename = relativeToGromaRoot(sourceFilename)
    if (!isRecord(filename)) continue
    if (filename.startsWith('drafts/')) drafts.push({ sourceFilename, markdown: source })
    else documents.push(parseArchitectureDocument(sourceFilename, source))
  }
  return groupRecords(await Promise.all(documents), drafts.filter(isDraftPage))
}

function groupRecords(parsed: ArchitectureDocument[], drafts: DraftRecord[]): ArchitectureRecords {
  const documents: ArchitectureDocument[] = []
  const flows: ArchitectureDocument[] = []
  const groups: ArchitectureDocument[] = []
  for (const document of parsed) {
    if (!isConcept(document.frontmatter)) continue
    const type = requireConceptType(document.frontmatter, document.sourceFilename)
    if (type === FLOW_TYPE) flows.push(document)
    if (type === GROUP_TYPE) groups.push(document)
    if (c4Kind(type) !== undefined) documents.push(document)
  }

  return { documents, drafts, flows, groups }
}
