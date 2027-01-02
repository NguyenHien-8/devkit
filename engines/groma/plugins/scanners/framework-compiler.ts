import { AsyncLocalStorage } from 'node:async_hooks'
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { wasmURL } from '@typescript/typescript-wasip1-wasm'
import * as ast from 'typescript/ast'
import { type FileSystemCallbacks, serverFS } from 'typescript/fs'
import {
  API,
  type Symbol as CompilerSymbol,
  isUnionType,
  type Checker as NativeChecker,
  type Program,
  type ProjectReference,
  SymbolFlags,
  type Type,
  TypeFlags,
} from 'typescript/sync'
import { instantiateWasmSync, WasmTransport } from 'typescript/wasm'

import type { Checker } from './http-checker.ts'
import type { Node } from './http-syntax.ts'

export { version, versionMajorMinor } from 'typescript'
export * from 'typescript/ast'
export {
  type Checker as TypeChecker,
  DiagnosticCategory,
  type ParsedCommandLine,
  type Program,
  type Symbol,
  SymbolFlags,
  type Type,
  TypeFlags,
} from 'typescript/sync'
export type StringLiteralLike = ast.StringLiteral | ast.NoSubstitutionTemplateLiteral
export function isStringLiteralLike(node: ast.Node): node is StringLiteralLike {
  return ast.isStringLiteral(node) || ast.isNoSubstitutionTemplateLiteral(node)
}
export {
  isClassLikeDeclaration as isClassLike,
  isFunctionLikeDeclaration as isFunctionLike,
  isParameterDeclaration as isParameter,
  isPropertySignatureDeclaration as isPropertySignature,
  isTypeAssertion as isTypeAssertionExpression,
} from 'typescript/ast'

export function forEachChild(node: ast.Node, visit: (child: ast.Node) => void): void {
  node.forEachChild(child => {
    visit(child)
  })
}
export function getModifiers(node: ast.Node) {
  return node.getModifiers()
}
export function getDecorators(node: ast.Node) {
  return ast.canHaveDecorators(node) ? node.modifiers?.filter(ast.isDecorator) : undefined
}

export function resolveProjectReferencePath(reference: ProjectReference): string {
  return reference.path.endsWith('.json') ? reference.path : path.join(reference.path, 'tsconfig.json')
}

function optional<T>(read: () => T): T | undefined {
  try {
    return read()
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return undefined
    throw error
  }
}

export function fileExists(file: string): boolean {
  return optional(() => statSync(file).isFile()) ?? false
}

// Share only compiled WASM code. Every scan owns its reactor, files and symbol handles.
let module: WebAssembly.Module | undefined
const active = new AsyncLocalStorage<Compiler>()

class Compiler {
  readonly api: API
  private readonly transport: WasmTransport
  private discarded = false
  private configReads?: Map<string, string>
  readonly virtual = new Map<string, string>()
  constructor(root: string, isolated: boolean) {
    const files: FileSystemCallbacks = {
      fileExists: file =>
        file.startsWith('bundled:') ? serverFS.useOS : this.virtual.has(file) || (!isolated && fileExists(file)),
      directoryExists: directory =>
        directory.startsWith('bundled:')
          ? serverFS.useOS
          : !isolated && !!optional(() => statSync(directory).isDirectory()),
      readFile: file => {
        if (file.startsWith('bundled:')) return serverFS.useOS
        const text = this.virtual.get(file) ?? (isolated ? undefined : optional(() => readFileSync(file, 'utf8')))
        if (text !== undefined) this.configReads?.set(file, text)
        return text
      },
      realpath: file =>
        isolated || file.startsWith('bundled:')
          ? file
          : (optional(() => realpathSync(file).replaceAll(path.sep, '/')) ?? file),
      getAccessibleEntries(directory) {
        if (directory.startsWith('bundled:')) return serverFS.useOS
        const entries = isolated ? [] : (optional(() => readdirSync(directory, { withFileTypes: true })) ?? [])
        const files: string[] = []
        const directories: string[] = []
        const symlinks: string[] = []
        for (const entry of entries) {
          if (entry.isSymbolicLink()) symlinks.push(entry.name)
          const stat = entry.isSymbolicLink() ? optional(() => statSync(path.join(directory, entry.name))) : entry
          if (stat?.isDirectory()) directories.push(entry.name)
          if (stat?.isFile()) files.push(entry.name)
        }
        return { files, directories, symlinks }
      },
      stat: serverFS.fakeStat,
      writeFile: serverFS.error,
      removeFile: serverFS.error,
    }
    module ??= new WebAssembly.Module(readFileSync(wasmURL))
    this.transport = new WasmTransport({
      instance: instantiateWasmSync(module),
      cwd: path.resolve(root).replaceAll(path.sep, '/'),
      useCaseSensitiveFileNames: process.platform !== 'win32' && process.platform !== 'darwin',
      fs: files,
    })
    this.api = new API({ transport: this.transport })
  }

  // The SDK merges TypeScript options only. Ask it to resolve one extends entry
  // so other tools can read the same config, including package exports and JSONC.
  baseConfig(file: string, reference: string) {
    const reads = new Map<string, string>()
    this.configReads = reads
    try {
      this.api.parseJsonConfigFileContent({ extends: reference, files: [] }, { configFileName: file })
    } finally {
      this.configReads = undefined
    }
    for (const [name, text] of reads) {
      if (path.basename(name) === 'package.json') continue
      return { file: name, raw: this.api.parseConfigFileTextToJson(name, text).config }
    }
    return undefined
  }

  // A trapped reactor cannot service the snapshot requests made by API.close().
  discard() {
    this.discarded = true
    this.transport.close()
  }

  close() {
    if (!this.discarded) this.api.close()
  }
}

export function compiler(): Compiler {
  const session = active.getStore()
  if (!session) throw new Error('TypeScript scan session is not active')
  return session
}

export async function withCompiler<T>(root: string, scan: () => Promise<T>, isolated = false): Promise<T> {
  const session = new Compiler(root, isolated)
  try {
    return await active.run(session, scan)
  } finally {
    session.close()
  }
}

export function createSourceFile(file: string, text: string): ast.SourceFile {
  return compiler().api.createSourceFile(file, text).sourceFile
}

export function sources(program: Program, select: (file: string) => boolean): ast.SourceFile[] {
  return program
    .getSourceFileNames()
    .filter(file => !file.startsWith('bundled:') && select(file))
    .flatMap(file => program.getSourceFile(file) ?? [])
}

function primitive(type: Type): boolean {
  if (isUnionType(type)) return type.getTypes().every(primitive)
  const mask =
    TypeFlags.StringLike |
    TypeFlags.NumberLike |
    TypeFlags.BigIntLike |
    TypeFlags.BooleanLike |
    TypeFlags.EnumLike |
    TypeFlags.ESSymbolLike |
    TypeFlags.VoidLike |
    TypeFlags.Null
  return !!(type.flags & mask)
}

export function frameworkChecker(checker: NativeChecker): Checker {
  const symbol = (value: object) => value as CompilerSymbol
  const native = (node: Node) => node as unknown as ast.Node
  return {
    symbolsAt: async nodes => nodes.map(node => checker.getSymbolAtLocation(native(node))),
    shorthandValue: async node => checker.getShorthandAssignmentValueSymbol(native(node)),
    aliased: async handle =>
      symbol(handle).flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol(handle)) : handle,
    module: handle => !!(symbol(handle).flags & SymbolFlags.ValueModule),
    declaration: async handle => (symbol(handle).valueDeclaration ?? symbol(handle).declarations[0])?.resolve(),
    declarationCount: handle => symbol(handle).declarations.length,
    exportsOf: async handle => [...checker.getExportsOfModule(symbol(handle))],
    primitiveAt: async node => primitive(checker.getTypeAtLocation(native(node))),
    same: (left, right) => symbol(left).id === symbol(right).id,
  }
}
