import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { scannerMetadata } from './package-metadata.ts'

/** Bundle the SDK and keep its WASM compiler (including standard libraries) beside the entry point. */
export async function buildFrameworkPackage(root: string, destination: string): Promise<void> {
  const manifestFile = path.join(root, 'package.json')
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  const id: string = manifest.groma.scanner.id
  const wasm = createRequire(import.meta.url).resolve('@typescript/typescript-wasip1-wasm/lib/tsc.wasm')
  const output = path.join(destination, 'dist')
  await mkdir(output, { recursive: true })
  const result = await Bun.build({
    entrypoints: [path.join(root, 'src/index.ts')],
    outdir: output,
    target: 'bun',
    format: 'esm',
    naming: 'index.js',
    plugins: [
      {
        name: `${id}-typescript`,
        setup(build) {
          build.onLoad({ filter: /[/\\]typescript-wasip1-wasm[/\\]dist[/\\]index\.js$/ }, () => ({
            loader: 'js',
            contents: "export const wasmURL = new URL('./tsc.wasm', import.meta.url)",
          }))
        },
      },
    ],
  })
  if (!result.success) throw new Error(result.logs.join('\n'))
  await cp(wasm, path.join(output, 'tsc.wasm'))
  await writeFile(
    path.join(destination, 'package.json'),
    `${JSON.stringify(
      {
        ...scannerMetadata(manifest),
        groma: { scanner: { ...manifest.groma.scanner, entry: './dist/index.js' } },
      },
      null,
      2,
    )}\n`,
  )
  await cp(
    path.join(root, '../../../../../docs/architecture/scanners', id, 'index.md'),
    path.join(destination, 'README.md'),
  )
  await cp(
    path.join(root, '../../../../../docs/architecture/scanners', id, 'validation.md'),
    path.join(destination, 'validation.md'),
  )
}
