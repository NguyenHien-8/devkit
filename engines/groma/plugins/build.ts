import { existsSync } from 'node:fs'
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { officialScannerCatalog } from '../src/features/scanning/runtime/modules/official-catalog.ts'
import {
  csharpRuntime,
  packageAssets,
  publishDirectory,
} from '../src/features/scanning/runtime/modules/package-assets.ts'

const args = process.argv.slice(2)
const supported = officialScannerCatalog.map(scanner => scanner.id)
const ids = args.length === 1 && args[0] === '--all' ? supported : args
if (!ids.length || ids.some(id => !supported.includes(id))) {
  throw new Error(`Choose one or more scanner IDs: ${supported.join(', ')}`)
}

// Build only the requested host packages. Never leave a partial package at the install path.
const output = path.join(import.meta.dir, 'dist')
await mkdir(output, { recursive: true })
for (const id of new Set(ids)) {
  const builder =
    id === 'csharp' ? await import('../scripts/package-csharp-scanner.ts') : await import(`./scanners/${id}/build.ts`)
  const stage = await mkdtemp(path.join(output, `.${id}-`))
  const destination = path.join(output, id)
  try {
    await builder.buildPackage(stage)
    const manifest = JSON.parse(await readFile(path.join(stage, 'package.json'), 'utf8'))
    if (manifest.groma.scanner.id !== id || manifest.name !== `@groma/scanner-${id}`)
      throw new Error(`Invalid package for ${id}`)
    await access(path.join(stage, manifest.groma.scanner.entry))
    await access(path.join(stage, 'LICENSE'))
    const assets = await packageAssets(stage, 'bundle')
    delete assets['package.json']
    if (id === 'csharp') manifest.devkitRuntime = await packageAssets(csharpRuntime(stage), 'bundle')
    await writeFile(
      path.join(stage, 'package.json'),
      `${JSON.stringify({ ...manifest, devkitAssets: assets }, null, 2)}\n`,
    )
    const previous = `${stage}-previous`
    if (existsSync(destination)) await publishDirectory(destination, previous)
    try {
      await publishDirectory(stage, destination)
    } catch (error) {
      if (existsSync(previous)) await publishDirectory(previous, destination)
      throw error
    }
    await rm(previous, { recursive: true, force: true })
    // Source adapters used by scanner authors resolve workers relative to their own module.
    const local = path.join(import.meta.dir, 'scanners', id, 'dist')
    if (id === 'javascript') await cp(destination, path.join(local, 'package'), { recursive: true })
    else if (manifest.groma.scanner.entry === './src/index.js' && existsSync(path.join(destination, 'dist'))) {
      await cp(path.join(destination, 'dist'), local, { recursive: true })
    }
    console.log(destination)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}
