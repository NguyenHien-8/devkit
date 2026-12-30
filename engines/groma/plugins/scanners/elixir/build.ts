import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGrammarPackage } from '../parser-package.ts'

const root = fileURLToPath(new URL('./', import.meta.url))

/** Ship the parser with the scanner; consumers never install Elixir, Erlang or Mix, or compile a grammar. */
export function buildPackage(destination: string): Promise<void> {
  return buildGrammarPackage(root, destination, 'elixir')
}

if (import.meta.main) {
  const destination = path.resolve(process.argv[2] ?? path.join(root, 'dist/package'))
  await buildPackage(destination)
  console.log(destination)
}
