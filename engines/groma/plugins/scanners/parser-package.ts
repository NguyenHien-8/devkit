import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

/** Bundle the parser and derive the published file list from the assets actually copied. */
export async function buildParserPackage(
  root: string,
  destination: string,
  options: {
    target: 'bun' | 'node'
    exports?: boolean
    assets: Record<string, string>
  },
): Promise<void> {
  const { dependencies, devDependencies, ...manifest } = JSON.parse(
    await readFile(path.join(root, 'package.json'), 'utf8'),
  )
  const id = manifest.groma.scanner.id
  const docs = path.join(root, '../../../../../docs/architecture/scanners', id)
  const directory = options.target === 'node' ? 'src' : 'dist'
  const entry = `./${directory}/index.js`
  await mkdir(path.join(destination, 'dist'), { recursive: true })
  const built = await Bun.build({
    entrypoints: [path.join(root, 'src/index.ts')],
    outdir: path.join(destination, directory),
    target: options.target,
    format: 'esm',
    naming: 'index.js',
  })
  if (!built.success) throw new AggregateError(built.logs, `${id} scanner build failed`)
  const assets = {
    LICENSE: path.join(root, '../../../LICENSE'),
    ...options.assets,
    'README.md': path.join(docs, 'index.md'),
  }
  const files = new Set([directory, 'dist'])
  for (const [name, source] of Object.entries(assets)) {
    await cp(source, path.join(destination, name))
    files.add(name.split('/')[0])
  }
  await writeFile(
    path.join(destination, 'package.json'),
    `${JSON.stringify(
      {
        ...manifest,
        ...(options.exports ? { exports: entry } : {}),
        files: [...files],
        groma: { scanner: { ...manifest.groma.scanner, entry } },
      },
      null,
      2,
    )}\n`,
  )
}

/** Node-targeted grammars load both WASM files relative to the installed entry point. */
export async function buildGrammarPackage(root: string, destination: string, id: 'ruby' | 'elixir') {
  const require = createRequire(path.join(root, 'package.json'))
  const grammar = `tree-sitter-${id}`
  const grammarRoot = path.dirname(require.resolve(`${grammar}/package.json`))
  await buildParserPackage(root, destination, {
    target: 'node',
    assets: {
      [`dist/${grammar}.wasm`]: path.join(grammarRoot, `${grammar}.wasm`),
      'dist/web-tree-sitter.wasm': require.resolve('web-tree-sitter/web-tree-sitter.wasm'),
      'TREE-SITTER-LICENSE': path.join(path.dirname(require.resolve('web-tree-sitter')), 'LICENSE'),
      [`${id.toUpperCase()}-GRAMMAR-LICENSE`]: path.join(grammarRoot, 'LICENSE'),
      ...(id === 'elixir'
        ? { 'ELIXIR-GRAMMAR-NOTICE': path.join(root, 'ELIXIR-GRAMMAR-NOTICE') }
        : { 'INFLECTION-LICENSE': path.join(path.dirname(require.resolve('inflection/package.json')), 'LICENSE') }),
      'validation.md': path.join(root, '../../../../../docs/architecture/scanners', id, 'validation.md'),
    },
  })
}
