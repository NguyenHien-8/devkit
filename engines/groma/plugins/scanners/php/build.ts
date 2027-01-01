import { rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildParserPackage } from '../parser-package.ts'

const root = fileURLToPath(new URL('./', import.meta.url))

/** Bundle the PHP parser so scanning needs neither PHP nor Composer. */
export function buildPackage(destination: string): Promise<void> {
  const require = createRequire(import.meta.url)
  return buildParserPackage(root, destination, {
    target: 'bun',
    exports: true,
    assets: {
      'php-parser.LICENSE': path.join(path.dirname(require.resolve('php-parser/package.json')), 'LICENSE'),
    },
  })
}

if (import.meta.main) {
  const destination = process.argv[2] ?? path.join(root, 'dist/package')
  await rm(destination, { recursive: true, force: true })
  await buildPackage(destination)
  console.log(destination)
}
