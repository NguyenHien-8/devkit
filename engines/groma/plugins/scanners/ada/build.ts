import { rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { scannerNotice } from '../notice-path.ts'
import { buildParserPackage } from '../parser-package.ts'

const root = fileURLToPath(new URL('./', import.meta.url))

/** Both WASM assets are emitted by Bun's file loader; the installed module has no external imports. */
export function buildPackage(destination: string): Promise<void> {
  const require = createRequire(import.meta.url)
  return buildParserPackage(root, destination, {
    target: 'bun',
    assets: {
      'tree-sitter.LICENSE': path.join(path.dirname(require.resolve('web-tree-sitter')), 'LICENSE'),
      'THIRD-PARTY-NOTICES.txt': scannerNotice(root),
    },
  })
}

if (import.meta.main) {
  const destination = process.argv[2] ?? path.join(root, 'dist/package')
  await rm(destination, { recursive: true, force: true })
  await buildPackage(destination)
  console.log(destination)
}
