import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { directoryIdentity, inside, scanSource } from '../../../../../../shared/external-storage.ts'
import { GromaFileSystem, replaceFile } from '../../../infrastructure/groma-filesystem.ts'
import { repositoryListing } from '../../../infrastructure/repository-listing.ts'
import { annotateArchitecture } from '../../authoring/annotate.ts'
import { currentGitRevision } from '../../history/revisions.ts'
import { loadArchitecture } from '../../okf/architecture-reader.ts'
import type { ScannerRegistry } from '../runtime/registry.ts'

type Snapshot = Map<string, Buffer>
const proof = '.devkit-scan.json'
const stale = 'Source or architecture changed. Scan again before applying.'

/** Git HEAD alone misses dirty and untracked inputs, including a checkout replaced at the same path. */
async function scanInputs(root: string, registry: ScannerRegistry) {
  const source = scanSource(root)
  const identity = [directoryIdentity(root), directoryIdentity(source)]
  const [revision, listing] = await Promise.all([
    currentGitRevision(source, true).catch(() => null),
    registry.scannerIds.length ? repositoryListing(root, registry.useGitignore) : [],
  ])
  const files = listing.filter(registry.watchesFile)
  const canonical = await realpath(source)
  const digest = createHash('sha256')
  for (let start = 0; start < files.length; start += 24) {
    const hashes = await Promise.all(
      files.slice(start, start + 24).map(async file => {
        const location = path.join(source, file)
        if (!inside(canonical, await realpath(location))) throw new Error(`Unsafe scanner input: ${file}`)
        if (!(await lstat(location)).isFile()) throw new Error(`Invalid scanner input: ${file}`)
        return createHash('sha256')
          .update(await readFile(location))
          .digest('hex')
      }),
    )
    digest.update(JSON.stringify(hashes))
  }
  return { listing, stamp: { source, identity, revision, files, digest: digest.digest('hex') } }
}

async function snapshot(fs: GromaFileSystem): Promise<Snapshot> {
  const files: Snapshot = new Map()
  async function visit(dir: string) {
    for (const entry of await fs.list(dir)) {
      const file = path.posix.join(dir, entry.name)
      if (file === 'assets') continue
      if (entry.isSymbolicLink()) throw new Error(`Unsafe architecture link: ${file}`)
      if (entry.isDirectory()) await visit(file)
      else if (entry.isFile() && (file.endsWith('.md') || file === 'config.json')) {
        files.set(file, await readFile(fs.absolute(file)))
      }
    }
  }
  await visit('')
  return files
}

async function validate(root: string) {
  annotateArchitecture(await loadArchitecture(root))
}

/** Run the normal OKF writers in a private, short-lived directory. Never stage source, assets or links. */
export async function stage(fs: GromaFileSystem, before: Snapshot, reconcile: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(tmpdir(), 'devkit-preview-'))
  try {
    const temp = GromaFileSystem.initialize(root, fs.directory)
    for (const [file, bytes] of before) {
      const location = temp.absolute(file)
      await mkdir(path.dirname(location), { recursive: true })
      await writeFile(location, bytes, { flag: 'wx' })
    }
    await reconcile(root)
    await validate(root)
    return await snapshot(temp)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

export async function scanBase(root: string, registry: ScannerRegistry) {
  const fs = GromaFileSystem.open(root)
  const [before, { listing, stamp: inputs }] = await Promise.all([
    fs.withRead(() => snapshot(fs)),
    scanInputs(root, registry),
  ])
  const external = inputs.source !== root
  const provenance = path.join(root, proof)
  async function priorProof() {
    if (!external) return
    const info = await lstat(provenance).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (info && !info.isFile()) throw new Error('Invalid scan provenance file')
    return info ? await readFile(provenance) : undefined
  }
  const prior = await priorProof()

  async function persist(after: Snapshot, scanners: unknown[], authorize: () => Promise<boolean>) {
    const paths = new Set([...before.keys(), ...after.keys()])
    const changes = [...paths].filter(file => !isDeepStrictEqual(before.get(file), after.get(file)))
    const metadata = { kind: 'working-tree', head: inputs.revision, scanners }
    const previous = prior && JSON.parse(prior.toString())
    const updateProof =
      external &&
      scanners.length > 0 &&
      (changes.length || !isDeepStrictEqual(previous, { ...metadata, scannedAt: previous?.scannedAt }))
    if (!changes.length && !updateProof) return
    const apply = async () => {
      if (
        !isDeepStrictEqual(inputs, (await scanInputs(root, registry)).stamp) ||
        !isDeepStrictEqual(before, await snapshot(fs)) ||
        !isDeepStrictEqual(prior, await priorProof())
      )
        throw new Error(stale)
      if (!(await authorize())) throw new Error('Scan access denied')
      const undo: (() => Promise<void>)[] = []
      try {
        for (const file of changes) {
          const location = fs.absolute(file)
          const original = before.get(file)
          const next = after.get(file)
          if (next) {
            let folder = ''
            for (const part of file.split('/').slice(0, -1)) {
              folder = path.posix.join(folder, part)
              if (fs.exists(folder)) continue
              const created = fs.absolute(folder)
              await mkdir(created)
              undo.push(() => rmdir(created))
            }
            await replaceFile(fs.absolute(file), next)
          } else await unlink(location)
          undo.push(() => (original ? replaceFile(fs.absolute(file), original) : unlink(fs.absolute(file))))
        }
        if (changes.length) await validate(root)
        if (updateProof) {
          const record = { ...metadata, scannedAt: new Date().toISOString() }
          await replaceFile(provenance, JSON.stringify(record, null, 2))
        }
      } catch (error) {
        const errors = [error]
        for (const rollback of undo.reverse()) await rollback().catch(failure => errors.push(failure))
        if (errors.length > 1) throw new AggregateError(errors, 'Could not fully restore architecture changes')
        throw error
      }
    }
    await fs.withAccess(apply)
  }
  return { fs, before, listing, inputs, persist }
}
