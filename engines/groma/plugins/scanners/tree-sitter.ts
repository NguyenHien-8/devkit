import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Language, type Node, Parser } from 'web-tree-sitter'

// File imports are absolute during development and relative to the scanner entry after bundling.
export function lazyLanguage(moduleUrl: string, runtime: string, grammar: string) {
  const asset = (file: string) => readFile(path.isAbsolute(file) ? file : new URL(file, moduleUrl))
  let language: Promise<Language> | undefined
  async function load() {
    await Parser.init({ wasmBinary: await asset(runtime) })
    return Language.load(await asset(grammar))
  }
  return () => (language ??= load())
}

function syntaxError(node: Node): Node | undefined {
  if (node.isError || node.isMissing) return node
  for (const child of node.children) {
    if (!child.hasError && !child.isMissing) continue
    const error = syntaxError(child)
    if (error) return error
  }
}

/** Inspect UTF-16 positions synchronously. Nodes must not escape the lifetime of their tree. */
export function sourceParser(id: string, load: () => Promise<Language>, message: string) {
  return async function parse<T>(file: string, source: string, inspect: (root: Node) => T): Promise<T> {
    const language = await load()
    const parser = new Parser()
    try {
      parser.setLanguage(language)
      const tree = parser.parse(source)
      if (!tree) throw new Error(`${id}: ${file}: parser produced no syntax tree`)
      try {
        const error = syntaxError(tree.rootNode)
        if (error) {
          const { row, column } = error.startPosition
          throw new Error(`${id}: ${file}:${row + 1}:${column + 1}: ${message}`)
        }
        return inspect(tree.rootNode)
      } finally {
        tree.delete()
      }
    } finally {
      parser.delete()
    }
  }
}
