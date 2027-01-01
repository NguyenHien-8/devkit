import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { architectureRegistry } from '../../../../src/features/architecture/services/architecture-work.ts'
import { writes } from '../../src/features/authoring/authoring.ts'
import { queryReferences } from '../../src/features/model/references.ts'
import { findStoredRelationship } from '../../src/features/relationships/relationship-markdown.ts'
import { superprojectTreeIfConfigured } from '../../src/features/workspaces/supergraph.ts'
import { createWebSiteRouter } from '../../src/features/workspaces/web/workspace/server.ts'
import { inWorkspace } from '../../src/features/workspaces/workspace-context.ts'
import { requireValue } from '../../src/shared/require-value.ts'
import { mountProjects, withRegistry } from '../support/helpers.ts'

test('task IDs win over filenames, explicit edits still resolve owners and snapshots refresh', async () => {
  const root = await mkdtemp(join(tmpdir(), 'architecture-query-'))
  try {
    await mkdir(join(root, 'groma'))
    let reads = 0
    const query = {
      root,
      cacheKey: {},
      ids: ['orders'],
      sources: ['orders'],
      readText: (file: string) => {
        reads++
        return Bun.file(join(root, file)).text()
      },
    }
    for (const id of ['orders', 'buyer']) {
      await writeFile(
        join(root, 'groma', `${id}.md`),
        '---\ntype: C4 Component\ntitle: Demo\ngroma:\n  id: ' +
          id +
          '\n  code:\n    - file: ' +
          (id === 'orders' ? 'main.ts' : 'orders') +
          '\n---\n',
      )
    }
    expect((await queryReferences(query)).elements.map(e => e.id)).toEqual(['orders'])
    expect((await queryReferences({ ...query, modifiedFiles: ['orders'] })).elements).toHaveLength(2)
    expect(reads).toBe(2)
    await writeFile(join(root, 'groma/orders.md'), 'damaged')
    expect((await queryReferences(query)).elements.map(e => e.id)).toEqual(['buyer'])
    await rm(join(root, 'groma/buyer.md'))
    expect((await queryReferences(query)).elements).toEqual([])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('unregistered projects never become mounts', () =>
  withRegistry(async () => {
    const root = await mkdtemp(join(tmpdir(), 'architecture-empty-'))
    try {
      await mkdir(join(root, 'groma'))
      await writeFile(join(root, 'groma/config.json'), JSON.stringify({ projects: ['./child'] }))
      expect(await superprojectTreeIfConfigured(root)).toBeUndefined()
      const registry = await architectureRegistry(root, [])
      expect(await inWorkspace(registry, () => superprojectTreeIfConfigured(root))).toBeUndefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }))

for (const scan of [undefined, true, false])
  test(`combined map shares scanner policy with the child (scan: ${scan})`, () =>
    withRegistry(async () => {
      const root = await mkdtemp(join(tmpdir(), 'architecture-live-'))
      const first = join(root, 'first')
      let router: Awaited<ReturnType<typeof createWebSiteRouter>> | undefined
      try {
        await cp(join(import.meta.dir, '../../test/fixtures/workspace'), root, { recursive: true })
        execFileSync('git', ['init', '--quiet'], { cwd: root })
        await mkdir(join(root, 'groma'))
        await mountProjects(root, ['first', 'second'])
        await mkdir(join(first, 'plugin'))
        await writeFile(
          join(first, 'plugin/package.json'),
          JSON.stringify({
            name: 'live-scanner',
            version: '1.0.0',
            type: 'module',
            groma: { scanner: { id: 'live', entry: './scanner.js', include: ['*.live'] } },
          }),
        )
        await writeFile(
          join(first, 'plugin/scanner.js'),
          `import {appendFile} from 'node:fs/promises'
      export default {id:'live',async scan(root){await appendFile(root+'/calls.txt','x')}}`,
        )
        await writeFile(
          join(first, 'groma/config.json'),
          JSON.stringify({ scanners: [{ id: 'live', source: './plugin', include: ['*.live'] }] }),
        )
        router = await createWebSiteRouter(root, { scan })
        await router.open()
        const ready = async (path: string) =>
          expect((await requireValue(router).fetch(new Request(`http://localhost/${path}ready`))).status).toBe(204)
        await ready('')
        const calls = () => readFile(join(first, 'calls.txt'), 'utf8').catch(() => '')
        expect(await calls()).toBe('')
        if (scan === false) {
          await ready('projects/first/')
          await writeFile(join(first, 'probe.live'), 'disabled')
          await Bun.sleep(500)
          expect(await calls()).toBe('')
          return
        }
        for (const expected of ['x', scan ? 'xxx' : 'xx']) {
          if (expected !== 'x') {
            await ready('projects/first/')
            await ready('projects/first/')
            expect(await calls()).toBe(scan ? 'xx' : 'x')
          }
          await writeFile(join(first, 'probe.live'), expected)
          const deadline = Date.now() + 3000
          while ((await calls()).length < expected.length && Date.now() < deadline) await Bun.sleep(50)
          await Bun.sleep(200)
          expect(await calls()).toBe(expected)
        }
      } finally {
        await router?.close()
        await rm(root, { recursive: true, force: true })
      }
    }))

test('linked routes and combined maps enforce canonical project permissions, including cached sites', () =>
  withRegistry(async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'architecture-access-')))
    const first = join(root, 'first')
    const second = join(root, 'second')
    let router: Awaited<ReturnType<typeof createWebSiteRouter>> | undefined
    try {
      await cp(join(import.meta.dir, '../../test/fixtures/workspace'), root, { recursive: true })
      await mkdir(join(root, 'groma'))
      await mountProjects(root, ['first', 'second'])
      await symlink(second, join(root, 'alias'), process.platform === 'win32' ? 'junction' : 'dir')
      await writes.add(first, { thing: 'external', name: 'Partner', project: '../alias#app', overview: 'Partner' })
      const allowed = new Set([root, first])
      router = await createWebSiteRouter(root, {
        canRead: async target => allowed.has(target),
        canWrite: async target => target !== second,
        canScan: async target => target === first,
        canManagePlugins: async () => false,
      })
      await router.open()
      const get = (path: string, method = 'GET') =>
        requireValue(router).fetch(new Request(`http://localhost/${path}`, { method }))
      const linked = 'projects/first/linked/partner/'
      expect((await get('projects/first/ready')).status).toBe(204)
      expect(await (await get('projects/first/world.json')).text()).not.toContain('linked/partner/')
      expect((await get(`${linked}world.json`)).status).toBe(404)
      expect((await get('projects/second/source.json')).status).toBe(404)
      for (const method of ['GET', 'POST', 'HEAD']) {
        expect((await get('projects/first/plugin-settings?updates', method)).status).toBe(403)
      }
      allowed.add(second)
      expect((await get(`${linked}ready`)).status).toBe(204)
      expect(await (await get(`${linked}world.json`)).text()).toContain('Second app')
      expect((await get(`${linked}edit`, 'POST')).status).toBe(403)
      expect((await get('projects/second/api/assets', 'POST')).status).toBe(403)
      allowed.delete(second)
      expect((await get(`${linked}source.json`)).status).toBe(404)
      allowed.delete(root)
      expect((await get('world.json')).status).toBe(403)
    } finally {
      await router?.close()
      await rm(root, { recursive: true, force: true })
    }
  }))

test('relationship lookup prefers authored rows without reordering inferred matches or reversing endpoints', () => {
  const inferred = { source: 'a', target: 'b', description: 'scan', technology: '', authored: false, document: 'a.md' }
  const authored = { ...inferred, description: 'written', authored: true }
  const rows = Object.freeze([inferred, authored, { ...authored, description: 'later' }])
  expect(findStoredRelationship(rows, 'a', 'b')).toBe(authored)
  expect(findStoredRelationship(rows, 'b', 'a')).toBeUndefined()
  expect(findStoredRelationship([inferred, { ...inferred }], 'a', 'b')).toBe(inferred)
})
