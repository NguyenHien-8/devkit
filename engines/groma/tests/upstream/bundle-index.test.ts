import { expect, test } from 'bun:test'
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseMarkdown } from 'comark'
import { writes } from '../../src/features/authoring/authoring.ts'
import type { MarkdownNode } from '../../src/features/model/types.ts'
import { collectNodes } from '../../src/features/okf/architecture-markdown.ts'
import { loadArchitecture } from '../../src/features/okf/architecture-reader.ts'
import { removeDocument, writeDocument } from '../../src/features/okf/markdown-emitter.ts'
import { initializeGroma } from '../../src/features/setup/cli/initialize.ts'
import { gromaDirectories } from '../../src/infrastructure/architecture-location.ts'
import { GromaFileSystem } from '../../src/infrastructure/groma-filesystem.ts'

async function bundleMetadata(filesystem: GromaFileSystem): Promise<Record<string, unknown>> {
  return (await parseMarkdown(await filesystem.read('index.md'))).frontmatter
}

async function indexLinks(filesystem: GromaFileSystem): Promise<string[]> {
  const document = await parseMarkdown(await filesystem.read('index.md'))
  const nodes = document.nodes as MarkdownNode[]
  expect(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].some(tag => collectNodes(nodes, tag).length > 0)).toBe(true)
  return collectNodes(nodes, 'a')
    .map(link => String(link[1].href))
    .sort()
}

for (const directory of gromaDirectories) {
  test.concurrent(`initialization gives a new ${directory} bundle a navigable index`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'bundle-index-'))
    try {
      await initializeGroma(root, { directory, projectName: 'Field notes' })
      const filesystem = GromaFileSystem.open(root)
      expect(await indexLinks(filesystem)).toEqual(['project.md'])
      await initializeGroma(root)
      expect(await indexLinks(filesystem)).toEqual(['project.md'])
      expect(await bundleMetadata(filesystem)).toEqual({ okf_version: '0.3' })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test.concurrent(`${directory} rejects invalid OKF metadata before reading or writing`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'bundle-index-'))
    try {
      await initializeGroma(root, { directory, projectName: 'Field notes' })
      const filesystem = GromaFileSystem.open(root)
      const original = await filesystem.read('index.md')
      for (const metadata of [
        'title: Missing',
        'okf_version: "0.2"',
        'okf_version: "9.1"',
        'okf_version: 0.3',
        'okf_version: [',
        'okf_version: "0.3"\nokf_version: "0.3"',
      ]) {
        const index = original.replace('okf_version: "0.3"', metadata)
        await writeFile(filesystem.absolute('index.md'), index)
        await expect(loadArchitecture(root)).rejects.toThrow(/OKF|okf_version/)
        await expect(initializeGroma(root)).rejects.toThrow(/OKF|okf_version/)
        expect(await readFile(filesystem.absolute('index.md'), 'utf8')).toBe(index)
      }
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test.concurrent(`${directory} index follows immediate bundle contents through authoring`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'bundle-index-'))
    try {
      await cp(path.resolve(import.meta.dir, '../../test/fixtures/empty-project'), root, { recursive: true })
      await mkdir(path.dirname(path.join(root, directory)), { recursive: true })
      if (directory !== 'groma') await rename(path.join(root, 'groma'), path.join(root, directory))
      const filesystem = GromaFileSystem.open(root)
      await writeFile(
        filesystem.absolute('index.md'),
        '---\nokf_version: "0.3"\ntitle: Field notes\nlicense: MIT\n---\n',
      )
      expect((await initializeGroma(root)).status).toBe('unchanged')
      const source = '---\ntype: Note\n---\n\nExplains an operating decision.\n'
      await writeDocument(root, filesystem.sourceFilename('decisions.md'), source)
      await writeDocument(root, filesystem.sourceFilename('guides/operations.md'), source)
      await filesystem.write('config.json', '{}\n')
      const actor = await writes.add(root, { thing: 'actor', name: 'Operator', overview: 'Runs the service.' })
      expect(await indexLinks(filesystem)).toEqual(['actors/', 'decisions.md', 'guides/', 'project.md'])
      const index = await filesystem.read('index.md')
      await writeDocument(root, filesystem.sourceFilename('guides/nested/details.md'), source)
      expect(await filesystem.read('index.md')).toBe(index)
      await removeDocument(root, filesystem.sourceFilename('decisions.md'))
      // Git keeps no empty folder, so a link to one would lead nowhere in every other checkout.
      await writes.remove(root, { id: actor })
      expect(await indexLinks(filesystem)).toEqual(['guides/', 'project.md'])
      expect(await bundleMetadata(filesystem)).toEqual({ okf_version: '0.3', title: 'Field notes', license: 'MIT' })
      expect((await loadArchitecture(root)).documents).toEqual([])
      expect(await readFile(filesystem.absolute('guides/operations.md'), 'utf8')).toBe(source)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
}

test.concurrent('an OKF 0.3 bundle loads its records and leaves out Markdown that is no concept', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'bundle-index-'))
  try {
    await cp(path.resolve(import.meta.dir, '../../test/fixtures/validate'), root, { recursive: true })
    const records = await loadArchitecture(root)
    const filesystem = GromaFileSystem.open(root)
    await filesystem.write('drafts/README.md', '# How we plan\n')
    await filesystem.write('.notes/scratch.md', '---\ntype: C4 Actor\n---\n')
    expect(await loadArchitecture(root)).toEqual(records)
    await initializeGroma(root)
    expect(await bundleMetadata(filesystem)).toEqual({ okf_version: '0.3' })

    const buyer = await filesystem.read('actors/buyer.md')
    await filesystem.write('actors/buyer.md', buyer.replace(/^type: C4 Actor\r?\n/m, ''))
    await expect(loadArchitecture(root)).rejects.toThrow('actors/buyer.md')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test.concurrent('initialization refuses retired scanner settings and never converts them', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'bundle-config-'))
  try {
    const directory = path.join(root, 'groma')
    await mkdir(directory)
    const file = path.join(directory, 'scanners.json')
    await writeFile(file, '[]')
    await expect(initializeGroma(root, { directory: 'groma', projectName: 'Shop' })).rejects.toThrow('scanners.json')
    expect(await readFile(file, 'utf8')).toBe('[]')
    for (const name of ['project.md', 'index.md', 'config.json']) {
      expect(await Bun.file(path.join(directory, name)).exists()).toBe(false)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
