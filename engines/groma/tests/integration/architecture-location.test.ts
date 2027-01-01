import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rename, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addThing } from '../../src/features/authoring/add.ts'
import { listGromaRevisions } from '../../src/features/history/revisions.ts'
import { readComparison } from '../../src/features/history/snapshots.ts'
import { queryReferences } from '../../src/features/model/references.ts'
import { relationshipTargetFilename } from '../../src/features/okf/architecture-markdown.ts'
import { initializeGroma } from '../../src/features/setup/cli/initialize.ts'
import { findGromaRoot, resolveProjectTree } from '../../src/features/workspaces/project-discovery.ts'
import { inWorkspace } from '../../src/features/workspaces/workspace-context.ts'
import { readGromaConfig, writeGromaConfig } from '../../src/infrastructure/config.ts'
import { GromaFileSystem } from '../../src/infrastructure/groma-filesystem.ts'

const nested = 'docs/architecture/groma'

async function temporary(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(tmpdir(), 'architecture-location-'))
  try {
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('nested initialization, authoring, workspace mounting and safe paths', () =>
  temporary(async root => {
    for (const directory of ['../groma', 'docs/../groma', '/groma', 'docs\\architecture\\groma']) {
      expect(() => GromaFileSystem.initialize(root, directory)).toThrow()
    }
    await initializeGroma(root, { projectName: 'Hub', directory: nested })
    const fs = GromaFileSystem.open(root)
    expect(fs.directory).toBe(nested)
    expect(findGromaRoot(fs.absolute())).toBe(root)
    expect(relationshipTargetFilename(fs.sourceFilename('flows/read.md'), '/actors/reader.md')).toBe(
      `${nested}/actors/reader.md`,
    )
    for (const file of ['../outside', 'actors/../../outside', '..\\outside', '/outside', 'C:/outside']) {
      expect(() => fs.absolute(file)).toThrow()
      expect(() => fs.relative(`${nested}/${file}`)).toThrow()
    }
    await addThing(root, { thing: 'actor', name: 'Reader', overview: 'Reads orders.' })
    expect(fs.exists('actors/reader.md')).toBe(true)
    const child = path.join(root, 'shop')
    await mkdir(child)
    await initializeGroma(child, { projectName: 'Shop', directory: '.groma' })
    const registry = new Map([[root, [{ id: 'shop', path: child }]]])
    expect((await inWorkspace(registry, () => resolveProjectTree(root))).allProjects[0]?.hasBundle).toBe(true)
    await mkdir(path.join(root, 'groma'))
    expect(() => GromaFileSystem.find(root)).toThrow(/keep one/)
    await expect(fs.write('project.md', 'wrong')).rejects.toThrow(/keep one/)
  }))

test('rejects a nested architecture location through an outside link', () =>
  temporary(async root => {
    await temporary(async outside => {
      await symlink(outside, path.join(root, 'docs'), 'junction')
      expect(() => GromaFileSystem.initialize(root, nested)).toThrow(/Unsafe/)
    })
  }))

test('a move preserves file owners and resolves each historical Git tree independently', () =>
  temporary(async root => {
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', ...args], { cwd: root })
    git('init', '-q')
    await cp(path.resolve(import.meta.dir, '../../test/fixtures/source-view'), root, { recursive: true })
    git('add', '.')
    git('commit', '-qm', 'Legacy')
    await mkdir(path.join(root, 'docs/architecture'), { recursive: true })
    await rename(path.join(root, 'groma'), path.join(root, nested))
    git('add', '-A')
    git('commit', '-qm', 'Nested')
    const revisions = await listGromaRevisions(root)
    expect(revisions.map(item => item.subject)).toEqual(['Nested', 'Legacy'])
    const comparison = await readComparison(root, revisions[1], revisions[0])
    expect(comparison.project.title).toBeTruthy()
    const result = await queryReferences({
      root,
      ids: [],
      sources: ['src/orders.ts'],
      readText: file => readFile(path.join(root, file), 'utf8'),
    })
    expect(result.elements.map(item => item.id)).toEqual(['orders'])
  }))

test('configuration access refuses an index link before reading the bundle', () =>
  temporary(async root => {
    await initializeGroma(root, { directory: 'groma', projectName: 'Protected' })
    const config = path.join(root, 'groma/config.json')
    const original = await readFile(config)
    const index = path.join(root, 'groma/index.md')
    const outside = path.join(root, 'outside')
    await mkdir(outside)
    await rename(index, path.join(outside, 'index.md'))
    if (process.platform === 'win32') await symlink(outside, index, 'junction')
    else await symlink(path.join(outside, 'index.md'), index, 'file')
    await expect(readGromaConfig(root)).rejects.toThrow('Unsafe architecture link')
    await expect(writeGromaConfig(root, { scanners: [], workSources: [] })).rejects.toThrow('Unsafe architecture link')
    expect(await readFile(config)).toEqual(original)
  }))
