import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import packageJson from '../package.json' with { type: 'json' }
import { agentGuideSourceDirectory } from '../src/features/agent-instructions/agent-instructions.ts'
import { browserRenderer } from '../src/features/visualization/web/renderer-asset.ts'
import { packageAssetName } from '../src/infrastructure/compiled-asset.ts'

const engine = path.resolve(import.meta.dir, '..')
const dependencyAssets = Object.entries({
  ...packageJson.dependencies,
  ...packageJson.devDependencies,
}).filter(([, version]) => !version.startsWith('workspace:'))

async function prepareCreditAssets(root: string): Promise<string[]> {
  const assets: string[] = []
  for (const [name] of dependencyAssets) {
    const directory = path.join(root, packageAssetName(name))
    await mkdir(directory, { recursive: true })
    await copyFile(path.join(engine, 'node_modules', name, 'package.json'), path.join(directory, 'package.json'))
    for (const license of ['LICENSE', 'LICENSE.md']) {
      try {
        await copyFile(path.join(engine, 'node_modules', name, license), path.join(directory, 'LICENSE'))
        break
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    assets.push(directory)
  }
  return assets
}

async function prepareRendererAsset(root: string): Promise<string> {
  const renderer = browserRenderer
  const build = await Bun.build({
    entrypoints: [path.resolve(engine, renderer.entry)],
    target: 'browser',
  })
  const directory = path.join(root, renderer.asset)
  await mkdir(directory, { recursive: true })
  const [output] = build.outputs
  if (!output) throw new AggregateError(build.logs, 'Failed to build the architecture renderer')
  await writeFile(path.join(directory, 'index.js'), await output.text())
  return directory
}

export async function architectureAssets(root: string) {
  const docs = path.join(root, 'docs')
  await cp(agentGuideSourceDirectory, path.join(docs, 'agent-instructions'), { recursive: true })
  return [...(await prepareCreditAssets(root)), await prepareRendererAsset(root), docs]
}
