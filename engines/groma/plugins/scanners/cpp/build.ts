import { rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildParserPackage } from '../parser-package.ts'

const root = fileURLToPath(new URL('./', import.meta.url))

/** Bundle JavaScript and copy the parser WASM imports. This package is the same on every host. */
export function buildPackage(destination: string): Promise<void> {
  return buildParserPackage(root, destination, {
    target: 'bun',
    exports: true,
  })
}

if (import.meta.main) {
  const destination = process.argv[2] ?? path.join(root, 'dist/package')
  await rm(destination, { recursive: true, force: true })
  await buildPackage(destination)
  console.log(destination)
}
