import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { requireObject as object, parseScannerDiscovery, type ScannerDiscoveryMetadata } from '@groma/scanner'
import { assertActiveLocksHeld, withFileLock } from '../../../../../../../shared/file-lock.ts'
import { exactVersion, stringArray } from '../../../../infrastructure/config.ts'
import { gitEnvironment } from '../../../../infrastructure/git-environment.ts'
import { containedFile, csharpRuntime, packageAssets, publishDirectory, verifyAssets } from './package-assets.ts'
import { installDependencies } from './package-manager.ts'
import { isNpmPackageName } from './package-name.ts'
import { supports } from './published.ts'

export interface NpmScannerSource {
  kind: 'npm'
  name: string
  source: string
  version: string
}

export interface LocalScannerSource {
  kind: 'local'
  packageRoot: string
  source: string
}

export interface GitScannerSource {
  kind: 'git'
  repository: string
  revision: string
  source: string
}

export type ScannerSource = NpmScannerSource | LocalScannerSource | GitScannerSource

export interface ResolvedScannerPackage {
  discovery?: ScannerDiscoveryMetadata
  entry: string
  /** Git ignore patterns naming the files the scanner reads, written into its configuration when it is added. */
  include: string[]
  /** Default Git ignore patterns, written into the scanner's configuration when it is added. */
  exclude?: string[]
  id: string
  name: string
  version: string
}

const scannerId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function defaultScannerCacheRoot(): string {
  return path.join(homedir(), '.groma', 'cache', 'scanners')
}

function npmSource(source: string): NpmScannerSource | undefined {
  const separator = source.lastIndexOf('@')
  if (separator <= 0) return undefined
  const name = source.slice(0, separator)
  const version = source.slice(separator + 1)
  if (!isNpmPackageName(name) || !exactVersion.test(version)) return undefined
  return { kind: 'npm', name, source: `${name}@${version}`, version }
}

function projectLocalSource(repositoryRoot: string, absolute: string): string {
  const relative = path.relative(repositoryRoot, absolute)
  if (relative === '') return '.'
  if (relative.startsWith('..') || path.isAbsolute(relative)) return absolute
  return `./${relative.split(path.sep).join('/')}`
}

export function parseScannerSource(repositoryRoot: string, input: string): ScannerSource {
  const source = input.trim()
  if (source.startsWith('git+')) {
    const url = new URL(source.slice(4))
    const revision = url.hash.slice(1)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || !revision) {
      throw new Error('Git scanner source must be git+https://repository#tag-or-commit')
    }
    url.hash = ''
    return { kind: 'git', repository: url.href, revision, source: `git+${url.href}#${revision}` }
  }
  const npm = npmSource(source)
  if (npm !== undefined) return npm
  if (!source.startsWith('.') && !path.isAbsolute(source)) {
    throw new Error(
      'scanner source must be an exact package@version, git+https://repository#tag-or-commit, or a local ./path',
    )
  }
  const packageRoot = path.resolve(repositoryRoot, source)
  return {
    kind: 'local',
    packageRoot,
    source: projectLocalSource(repositoryRoot, packageRoot),
  }
}

function installDirectory(cacheRoot: string, source: string): string {
  const key = createHash('sha256').update(source).digest('hex').slice(0, 16)
  return path.join(cacheRoot, key)
}

async function scannerEntry(packageRoot: string, value: unknown): Promise<string | undefined> {
  if (typeof value !== 'string' || !value.startsWith('./')) {
    throw new Error('scanner package.json groma.scanner.entry must be a relative ./path')
  }
  const entry = path.resolve(packageRoot, value)
  const relativeEntry = path.relative(packageRoot, entry)
  if (relativeEntry.startsWith('..') || path.isAbsolute(relativeEntry)) {
    throw new Error('scanner package.json entry must stay inside its package')
  }
  try {
    await containedFile(packageRoot, entry)
    if (!(await stat(entry)).isFile()) {
      throw new Error(`scanner package entry must be a file: ${value}`)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  return entry
}

/** A scanner manifest's include globs, which it must declare, and its optional default exclusions. */
function scannerLists(scanner: Record<string, unknown>): { include: string[]; exclude?: string[] } {
  if (!stringArray(scanner.include) || scanner.include.length === 0) {
    throw new Error('scanner package.json groma.scanner.include must list the files the scanner reads')
  }
  if (scanner.exclude !== undefined && !stringArray(scanner.exclude)) {
    throw new Error('scanner package.json groma.scanner.exclude must be an array of strings')
  }
  return { include: scanner.include, ...(scanner.exclude === undefined ? {} : { exclude: scanner.exclude }) }
}

async function scannerPackage(packageRoot: string): Promise<ResolvedScannerPackage | undefined> {
  let source: string
  try {
    source = await readFile(path.join(packageRoot, 'package.json'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
  const manifest = object(JSON.parse(source), 'scanner package.json')
  if (
    !supports(manifest.os as string[] | undefined, process.platform) ||
    !supports(manifest.cpu as string[] | undefined, process.arch)
  ) {
    throw new Error(`scanner does not support ${process.platform}/${process.arch}`)
  }
  if (manifest.devkitAssets)
    await verifyAssets(packageRoot, object(manifest.devkitAssets, 'scanner assets') as Record<string, string>)
  if (manifest.name === '@groma/scanner-csharp' && manifest.devkitRuntime) {
    await verifyAssets(
      csharpRuntime(packageRoot),
      object(manifest.devkitRuntime, 'scanner runtime') as Record<string, string>,
    )
  }
  const groma = object(manifest.groma, 'scanner package.json groma')
  const scanner = object(groma.scanner, 'scanner package.json groma.scanner')
  if (Object.keys(scanner).some(field => !['id', 'entry', 'discovery', 'include', 'exclude'].includes(field))) {
    throw new Error('scanner package.json groma.scanner may contain only id, entry, discovery, include and exclude')
  }
  const lists = scannerLists(scanner)
  if (typeof scanner.id !== 'string' || !scannerId.test(scanner.id)) {
    throw new Error('scanner package.json groma.scanner.id must be lowercase kebab-case')
  }
  if (typeof manifest.name !== 'string' || manifest.name.trim() === '') {
    throw new Error('scanner package.json name must be non-empty')
  }
  if (typeof manifest.version !== 'string' || manifest.version.trim() === '') {
    throw new Error('scanner package.json version must be non-empty')
  }
  const entry = await scannerEntry(packageRoot, scanner.entry)
  if (entry === undefined) return undefined
  return {
    entry,
    id: scanner.id,
    name: manifest.name,
    version: manifest.version,
    ...(scanner.discovery === undefined ? {} : { discovery: parseScannerDiscovery(scanner.discovery) }),
    ...lists,
  }
}

async function git(directory: string, ...args: string[]): Promise<string> {
  const child = Bun.spawn(['git', ...args], {
    cwd: directory,
    env: { ...gitEnvironment(true), GIT_TERMINAL_PROMPT: '0' },
    stdout: 'pipe',
    stderr: 'pipe',
    stdin: 'ignore',
  })
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  if (code !== 0) throw new Error(`could not install Git scanner: ${stderr.trim()}`)
  return stdout.trim()
}

type RemoteSource = GitScannerSource | NpmScannerSource

function cacheIdentity(source: RemoteSource) {
  return JSON.stringify([source.kind, source.source, process.platform, process.arch])
}

function packageRoot(directory: string, source: RemoteSource) {
  return source.kind === 'git' ? directory : path.join(directory, 'node_modules', ...source.name.split('/'))
}

async function checkedPackage(root: string, source: RemoteSource) {
  const resolved = await scannerPackage(root)
  if (resolved && source.kind === 'npm' && (resolved.name !== source.name || resolved.version !== source.version)) {
    throw new Error(`installed scanner does not match ${source.source}`)
  }
  return resolved
}

export async function resolveScannerPackage(
  source: ScannerSource,
  cacheRoot = defaultScannerCacheRoot(),
): Promise<ResolvedScannerPackage | undefined> {
  if (source.kind === 'local') return scannerPackage(source.packageRoot)
  const identity = cacheIdentity(source)
  const directory = installDirectory(cacheRoot, identity)
  let receipt: string
  try {
    receipt = await readFile(path.join(directory, 'receipt.json'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    // Pre-platform caches are read-only. Never install into a directory an older process may be using.
    return checkedPackage(packageRoot(installDirectory(cacheRoot, source.source), source), source)
  }
  const { key, assets, runtime } = JSON.parse(receipt)
  if (key !== identity) throw new Error('scanner cache identity mismatch')
  const root = packageRoot(path.join(directory, 'payload'), source)
  await containedFile(directory, root)
  await verifyAssets(root, assets)
  if (runtime) await verifyAssets(csharpRuntime(root), runtime)
  return checkedPackage(root, source)
}

async function publish(
  source: RemoteSource,
  stage: string,
  cacheRoot: string,
  registry?: string,
  signal?: AbortSignal,
) {
  const key = cacheIdentity(source)
  const destination = installDirectory(cacheRoot, key)
  return withFileLock(
    `${destination}.lock`,
    {
      staleMs: 30000,
      retries: 240,
      retryDelayMs: 50,
      maxRetryDelayMs: 500,
      randomizeRetry: true,
    },
    async () => {
      signal?.throwIfAborted()
      const existing = await resolveScannerPackage(source, cacheRoot)
      if (existing) return existing
      const payload = path.join(stage, 'payload')
      if (source.kind === 'npm') {
        await writeFile(
          path.join(payload, 'package.json'),
          JSON.stringify({
            private: true,
            dependencies: { [source.name]: source.version },
          }),
        )
      }
      await installDependencies(payload, source.source, registry, signal)
      const root = packageRoot(payload, source)
      await containedFile(payload, root)
      const resolved = await checkedPackage(root, source)
      if (!resolved) throw new Error(`installed scanner is missing: ${source.source}`)
      const assets = await packageAssets(root)
      let runtime: typeof assets | undefined
      if (resolved.name === '@groma/scanner-csharp') {
        const directory = csharpRuntime(root)
        await containedFile(payload, directory)
        const executable = process.platform === 'win32' ? 'Groma.CSharpScanner.exe' : 'Groma.CSharpScanner'
        await containedFile(directory, path.join(directory, 'worker', executable))
        runtime = await packageAssets(directory)
      }
      await writeFile(path.join(stage, 'receipt.json'), JSON.stringify({ key, assets, runtime }))
      signal?.throwIfAborted()
      assertActiveLocksHeld()
      await publishDirectory(stage, destination)
      return { ...resolved, entry: path.join(destination, path.relative(stage, resolved.entry)) }
    },
  )
}

async function checkout(source: GitScannerSource, directory: string) {
  await git(directory, 'init', '--quiet')
  const revision = /^[0-9a-f]{40}$/i.test(source.revision) ? source.revision : `refs/tags/${source.revision}`
  await git(directory, 'fetch', '--depth=1', source.repository, revision)
  const commit = await git(directory, 'rev-parse', 'FETCH_HEAD^{commit}')
  await git(directory, 'checkout', '--quiet', '--detach', commit)
  if (!(await scannerPackage(directory)))
    throw new Error('Git repository must contain a runnable scanner package at its root')
  return { ...source, revision: commit, source: `git+${source.repository}#${commit}` }
}

/** Readers only see immutable, fully verified packages. Tags are locked by resolved commit. */
export async function installScannerPackage(
  source: ScannerSource,
  cacheRoot = defaultScannerCacheRoot(),
  registry?: string,
  signal?: AbortSignal,
): Promise<{ source: string; package: ResolvedScannerPackage }> {
  const existing = await resolveScannerPackage(source, cacheRoot)
  if (existing) return { source: source.source, package: existing }
  if (source.kind === 'local') throw new Error(`scanner package not found: ${source.source}`)
  await mkdir(cacheRoot, { recursive: true })
  const stage = await mkdtemp(path.join(cacheRoot, '.install-'))
  try {
    const payload = path.join(stage, 'payload')
    await mkdir(payload)
    const pinned = source.kind === 'git' ? await checkout(source, payload) : source
    return { source: pinned.source, package: await publish(pinned, stage, cacheRoot, registry, signal) }
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 3 })
  }
}
