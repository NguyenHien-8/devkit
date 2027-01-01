import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { EMPTY_WORK_SOURCE } from '@devkit/work-source'
import { createExternal, createGroup } from '../../../../src/features/workspaces/services/external.ts'
import { selectWorkspaceProject } from '../../../../src/features/workspaces/services/workspace.ts'
import { loadAnnotatedArchitecture } from '../../src/app/core.ts'
import { listGromaRevisions, withSourceRevision } from '../../src/features/history/revisions.ts'
import { readComponentChanges, readSourceTexts, withSourceSnapshots } from '../../src/features/history/snapshots.ts'
import { planExportRevisions } from '../../src/features/history/supergraph-history.ts'
import { readCodeStructure } from '../../src/features/visualization/shared/source/structure.ts'
import { createWebMapSession } from '../../src/features/visualization/web/map-session.ts'

test('central records own changes, history and source reads only in the selected checkout', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'devkit-revisions-'))
  const vault = path.join(dir, 'data')
  const fixture = path.resolve(import.meta.dir, '../../test/fixtures/source-view')
  async function checkout(name: string) {
    const source = path.join(dir, name, 'shop')
    await mkdir(path.join(source, 'src'), { recursive: true })
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], {
        cwd: source,
        encoding: 'utf8',
      }).trim()
    git('init', '-q')
    await writeFile(path.join(source, 'src/orders.ts'), name)
    git('add', '.')
    git('commit', '-qm', name)
    return { id: name, source, revision: git('rev-parse', 'HEAD') }
  }
  try {
    const [a, b] = await Promise.all([checkout('first'), checkout('second')])
    await createExternal(vault, 'Team', [a, b])
    const { path: data } = await selectWorkspaceProject(vault, a.id)
    await cp(path.join(fixture, 'groma'), path.join(data, 'groma'), { recursive: true })
    await writeFile(path.join(a.source, 'src/orders.ts'), 'edited')
    await writeFile(path.join(b.source, 'other.ts'), 'private')
    // Inherit a different checkout's Git hook environment in an isolated process.
    const probe = Bun.spawn(
      [
        process.execPath,
        '-e',
        `
      import { repositoryListing } from './src/infrastructure/repository-listing.ts'
      import { currentGitRevision, listGitRevisions, listGromaRevisions } from './src/features/history/revisions.ts'
      const files = await repositoryListing(process.env.DATA)
      console.log(JSON.stringify([files, await currentGitRevision(process.env.SOURCE, true),
        await listGitRevisions(process.env.VAULT), await listGromaRevisions(process.env.VAULT)]))
    `,
      ],
      {
        cwd: path.resolve(import.meta.dir, '../..'),
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
          ...process.env,
          DATA: data,
          VAULT: vault,
          SOURCE: a.source,
          GIT_DIR: path.join(b.source, '.git'),
          GIT_WORK_TREE: b.source,
          GIT_COMMON_DIR: path.join(b.source, '.git'),
        },
      },
    )
    expect(await probe.exited, await new Response(probe.stderr).text()).toBe(0)
    expect(await new Response(probe.stdout).json()).toEqual([['src/orders.ts'], a.revision, [], []])
    const result = await readComponentChanges(data)
    expect(result.components.orders?.status).toBe('modified')
    expect(result.unowned).toEqual([])
    expect((await listGromaRevisions(data)).map(item => item.id)).toEqual([a.revision])
    const plan = await planExportRevisions(data, { revision: 'HEAD' })
    expect(
      await plan.to.withSnapshot(root =>
        withSourceSnapshots(data, plan.to.sliceRevisions, roots => readSourceTexts(root, ['src/orders.ts'], roots)),
      ),
    ).toEqual({ 'src/orders.ts': 'first' })
    await expect(planExportRevisions(data, { revision: b.revision })).rejects.toThrow()
    const session = await createWebMapSession(data, { scan: false, workSource: EMPTY_WORK_SOURCE })
    try {
      const request = (query: string) => session.fetch(new Request(`http://localhost/${query}`))
      const query = 'source.json?element=orders&file=src/orders.ts'
      expect(await (await request(query)).json()).toEqual({ source: 'edited' })
      expect(await (await request(`${query}&revision=${a.revision}`)).json()).toEqual({ source: 'first' })
      expect((await request(`${query}&revision=${b.revision}`)).status).toBe(404)
      const comparison = await (await request(`world.json?from=${a.revision}`)).json()
      expect(comparison.comparison.components.orders.status).toBe('modified')
    } finally {
      await session.close()
    }
    const plugin = path.join(data, 'outline')
    await mkdir(plugin)
    await writeFile(
      path.join(plugin, 'package.json'),
      JSON.stringify({
        name: 'outline',
        version: '1.0.0',
        groma: { scanner: { id: 'typescript', entry: './index.js', include: ['**/*.ts'] } },
      }),
    )
    await writeFile(
      path.join(plugin, 'index.js'),
      `export default {
      id: 'typescript', scan() {},
      readCodeStructure(root, references) { return references.map(({ file }) => ({ file, declarations: [] })) }
    }`,
    )
    await writeFile(
      path.join(data, 'groma/config.json'),
      JSON.stringify({
        scanners: [{ id: 'typescript', source: './outline', include: ['**/*.ts'] }],
      }),
    )
    const world = await loadAnnotatedArchitecture(data)
    const outline = () => readCodeStructure(data, world, null, 'orders')
    expect(await outline()).toEqual([{ file: 'src/orders.ts', declarations: [] }])
    await rm(path.join(a.source, 'src'), { recursive: true })
    await symlink(path.join(b.source, 'src'), path.join(a.source, 'src'), 'junction')
    expect(await outline()).toEqual([])
    // Missing references can still be virtual, but their parent must stay in this project.
    await rm(path.join(b.source, 'src/orders.ts'))
    expect(await outline()).toEqual([])
    await symlink(b.source, path.join(a.source, 'linked'), 'junction')
    await expect(readSourceTexts(data, ['linked/other.ts'])).rejects.toThrow('outside checkout')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a nested management scope cannot expose private files as source', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'devkit-aggregate-'))
  try {
    const source = path.join(dir, 'source')
    execFileSync('git', ['init', '-q', source])
    const root = path.join(dir, 'data')
    await createExternal(root, 'Office', [{ source, id: 'web', architecture: true }])
    const project = await createGroup(root, 'project', 'Product', ['web'])
    const group = path.join(root, project)
    expect(await listGromaRevisions(group)).toEqual([])
    await expect(withSourceRevision(group, null, async () => 'private')).rejects.toThrow('repository')
    const file = 'repo-web/devkit/config.yml'
    expect(await readSourceTexts(group, [file])).toEqual({ [file]: undefined })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
