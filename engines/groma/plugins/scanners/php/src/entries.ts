import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { ScanEntryPoint } from '@groma/scanner'
import { requireValue } from '../../../../src/shared/require-value.ts'
import { nearestProject } from '../../projects.ts'
import type { PhpHttpFacts } from './http.ts'

type Source = { file: string } & PhpHttpFacts

/** Composer binaries and direct PHP script commands that can name executable source. */
export function commandTargets(manifest: Record<string, unknown>): string[] {
  const bins =
    typeof manifest.bin === 'string'
      ? [manifest.bin]
      : Array.isArray(manifest.bin)
        ? manifest.bin.filter((value): value is string => typeof value === 'string')
        : []
  const scripts = manifest.scripts && typeof manifest.scripts === 'object' ? Object.values(manifest.scripts) : []
  const commands = scripts
    .flatMap(script => (Array.isArray(script) ? script : [script]))
    .flatMap(script => {
      const match = typeof script === 'string' && /^@?php\s+([\w./-]+)(?:\s|$)/.exec(script)
      return match ? [match[1]] : []
    })
  return [...bins, ...commands]
}

function includedFiles(
  entry: string,
  sources: ReadonlyMap<string, Source>,
  owner: (file: string) => string | undefined,
): string[] {
  const pending = [entry]
  const found = new Set<string>()
  while (pending.length) {
    const member = requireValue(pending.pop())
    const source = sources.get(member)
    if (!source || found.has(member) || owner(member) !== owner(entry)) continue
    found.add(member)
    for (const load of source.loads)
      if (load.include && load.target && !load.target.fromRoot) pending.push(load.target.path)
  }
  return [...found]
}

/** Composer command declarations and the local files they explicitly include. */
export async function phpEntries(root: string, evidence: Source[], manifests: string[]): Promise<ScanEntryPoint[]> {
  const directories = manifests.map(file => path.posix.dirname(file))
  const owner = (file: string) => nearestProject(file, directories)
  const byFile = new Map(evidence.map(file => [file.file, file]))
  const entries: ScanEntryPoint[] = []
  for (const declaration of manifests) {
    const directory = path.posix.dirname(declaration)
    const manifest = JSON.parse(await readFile(path.join(root, declaration), 'utf8'))
    for (const target of commandTargets(manifest)) {
      const file = path.posix.join(directory, target)
      const files = owner(file) === directory ? includedFiles(file, byFile, owner) : []
      if (files.length) entries.push({ file, declaration, name: path.posix.basename(target, '.php'), files })
    }
  }
  return entries
}
