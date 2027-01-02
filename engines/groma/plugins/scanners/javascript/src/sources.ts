import { readFile } from 'node:fs/promises'
import path from 'node:path'
import * as ts from '../../framework-compiler.ts'

const SOURCE = /\.(?:js|mjs|cjs|jsx)$/

/** One listed file with its syntax tree. */
export interface JavaScriptSource {
  /** The path Groma listed. A fact names the file by this path. */
  file: string
  /**
   * The file's syntax tree. Its `fileName` is the parser's own spelling of the path, in which a backslash is a
   * slash: that name may not exist on disk, or may be another listed file, so a fact does not name the file by it.
   */
  syntax: ts.SourceFile
  program: ts.Program
}

/** The JavaScript sources among a scanner's files. */
export function javaScriptFiles(files: readonly string[]): string[] {
  return files.filter(file => SOURCE.test(file))
}

/** Each isolated program sees only its own JavaScript file. */
export async function javaScriptSource(root: string, file: string): Promise<JavaScriptSource> {
  const text = await readFile(path.join(root, file), 'utf8')
  const session = ts.compiler()
  const name = path.resolve(root, file).replaceAll('\\', '/')
  session.virtual.clear()
  session.virtual.set(name, text)
  const program = session.api.createProgram([name], {
    allowJs: true,
    noLib: true,
    noResolve: true,
    types: [],
    noEmit: true,
  })
  const syntax = program.getSourceFile(name)
  if (!syntax) throw new Error(`Unable to parse ${file}`)
  return { file, syntax, program }
}
