import path from 'node:path'
import { sourceBuildEntries } from '../../entry-points/source.ts'
import * as ts from '../../framework-compiler.ts'
import type { JavaScriptSource } from './sources.ts'

/** Literal local module paths in authored JavaScript; external packages remain separate units. */
export async function javaScriptEntries(
  root: string,
  { file, syntax, program }: JavaScriptSource,
  files: ReadonlySet<string>,
) {
  const targets = syntax.imports.filter(ts.isStringLiteralLike).flatMap(imported => {
    if (!imported.text.startsWith('.')) return []
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), imported.text))
    const candidates = [
      base,
      ...['.js', '.mjs', '.cjs', '.jsx'].flatMap(extension => [base + extension, `${base}/index${extension}`]),
    ]
    return candidates.find(candidate => files.has(candidate)) ?? []
  })
  const entries = (await sourceBuildEntries(root, ts, ts.frameworkChecker(program.getProject().checker), [syntax])).map(
    entry => ({ ...entry, declaration: file }),
  )
  return { targets, entries }
}
