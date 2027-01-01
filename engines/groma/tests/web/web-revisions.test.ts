import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { EMPTY_WORK_SNAPSHOT } from '@devkit/work-source'
import { addThing } from '../../src/features/authoring/add.ts'
import { listGromaRevisions, readGitRevision } from '../../src/features/history/revisions.ts'
import { addRelation } from '../../src/features/relationships/relation.ts'
import { createWebMapSession } from '../../src/features/visualization/web/map-session.ts'
import type { WebPayload, WebRevision } from '../../src/features/visualization/web/payload.ts'
import { requireValue } from '../../src/shared/require-value.ts'
import { mountProjects, withRegistry } from '../support/helpers.ts'

test('a shallow Pages checkout labels only actual tags as releases', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'devkit-pages-revision-'))
  try {
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', ...args], { cwd: root })
    git('init', '--quiet')
    git('commit', '--quiet', '--allow-empty', '-m', 'Previous revision')
    git('commit', '--quiet', '--allow-empty', '-m', 'Published revision')
    git('clone', '--quiet', '--no-local', '--depth=1', '.', 'site')
    const site = path.join(root, 'site')
    const revision = await readGitRevision(site, 'HEAD')
    expect(revision.tag).toBeUndefined()
    git('-C', site, 'tag', 'v1.0.0')
    expect((await readGitRevision(site, 'HEAD')).tag).toBe('v1.0.0')
    git('-C', site, 'tag', 'grafted')
    expect((await readGitRevision(site, 'HEAD')).tag).toBe('grafted')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test.concurrent('web history includes source-only commits and reads the selected snapshot without changing checkout', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'groma-web-revisions-'))
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', ...args], {
      cwd: root,
      encoding: 'utf8',
    }).trim()
  let session: Awaited<ReturnType<typeof createWebMapSession>> | undefined
  try {
    git('init', '--quiet')
    git('config', 'core.autocrlf', 'false')
    await writeFile(path.join(root, 'README.md'), 'No architecture yet')
    git('add', '.')
    git('commit', '--quiet', '-m', 'Before architecture')
    const unsupported = git('rev-parse', 'HEAD')
    await cp(path.resolve(import.meta.dir, '../../test/fixtures/source-view'), root, { recursive: true })
    // The actor's document has a file name outside ASCII, and its relationship links to that document by name.
    const actor = await addThing(root, { thing: 'actor', name: 'Säkerhetsoperatör', overview: 'Reviews orders.' })
    await addRelation(root, { source: actor, target: 'orders', description: 'Reviews orders', technology: 'Browser' })
    git('add', '.')
    git('commit', '--quiet', '-m', 'Architecture snapshot')
    const before = git('rev-parse', 'HEAD')
    const original = await readFile(path.join(root, 'src/orders.ts'), 'utf8')
    const source = 'export const receipt = "changed source"\n'
    await writeFile(path.join(root, 'src/orders.ts'), source)
    git('add', '.')
    git('commit', '--quiet', '-m', 'Source-only receipt update', '-m', 'The architecture is unchanged.')
    const after = git('rev-parse', 'HEAD')
    // From here Git converts line endings in every checkout. A revision must still hold the committed bytes.
    git('config', 'core.autocrlf', 'true')
    const terminalHistory = await listGromaRevisions(root)
    expect(terminalHistory.map(revision => revision.id)).toEqual([before])
    session = await createWebMapSession(root, {
      scan: false,
      workSource: {
        async read() {
          return EMPTY_WORK_SNAPSHOT
        },
        async readItem() {
          throw new Error('No task')
        },
        watch() {
          return { close() {} }
        },
      },
    })
    const request = (url: string) => requireValue(session).fetch(new Request(`http://localhost${url}`))
    const revisions = (await (await request('/revisions.json')).json()) as WebRevision[]
    expect(revisions.map(revision => revision.id)).toEqual([after, before, unsupported])
    expect(revisions[0]?.body).toBe('The architecture is unchanged.')
    const selected = (await (await request(`/world.json?revision=${before}`)).json()) as WebPayload
    const component = requireValue(selected.world.elements.find(element => element.kind === 'component'))
    expect(selected.revision?.id).toBe(before)
    expect(selected.work.items).toEqual([])
    const query = new URLSearchParams({ element: component.representationId, file: 'src/orders.ts' })
    const oldSource = await (await request(`/source.json?${query}&revision=${before}`)).json()
    const newSource = await (await request(`/source.json?${query}&revision=${after}`)).json()
    expect(oldSource.source).toBe(original)
    expect(newSource.source).toBe(source)
    expect((await request(`/world.json?revision=${unsupported}`)).status).toBe(422)
    const comparison = (await (await request(`/world.json?from=${before}&revision=${after}`)).json()) as WebPayload
    expect(comparison.comparison?.from?.id).toBe(before)
    expect(comparison.comparison?.components[component.id]?.status).toBe('modified')
    // A request naming the newer commit as the start opens the same comparison, from the older commit.
    const reversed = (await (await request(`/world.json?from=${after}&revision=${before}`)).json()) as WebPayload
    expect([reversed.comparison?.from?.id, reversed.revision?.id]).toEqual([before, after])
    expect(comparison.work.items).toEqual([])
    const pairedSource = await (await request(`/source.json?${query}&from=${before}&revision=${after}`)).json()
    expect(pairedSource.source).toBe(source)
    expect((await request(`/world.json?from=${after}&revision=${after}`)).status).toBe(400)
    expect(git('rev-parse', 'HEAD')).toBe(after)
    expect(git('status', '--porcelain')).toBe('')
    const reader = requireValue((await request('/events')).body).getReader()
    try {
      await reader.read()
      await writeFile(path.join(root, 'src/orders.ts'), 'export const receipt = "live change"\n')
      let event = ''
      while (!event.startsWith('event: world')) {
        event = new TextDecoder().decode((await reader.read()).value)
      }
      const live = (await (await request(`/world.json?from=${after}`)).json()) as WebPayload
      expect(live.revision).toBeNull()
      expect(live.comparison?.components[component.id]?.status).toBe('modified')
      expect(live.generation).toBeGreaterThan(selected.generation)
    } finally {
      await reader.cancel()
    }
  } finally {
    await session?.close()
    await rm(root, { recursive: true, force: true })
  }
})

test.concurrent('superproject history expands submodule gitlinks and stays disabled for untracked sibling mounts', () =>
  withRegistry(async () => {
    const workspace = await mkdtemp(path.join(os.tmpdir(), 'groma-super-revisions-'))
    const runGit = (cwd: string, ...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Fixture',
          '-c',
          'user.email=fixture@example.test',
          '-c',
          'protocol.file.allow=always',
          ...args,
        ],
        { cwd, encoding: 'utf8' },
      ).trim()
    let subSession: Awaited<ReturnType<typeof createWebMapSession>> | undefined
    let looseSession: Awaited<ReturnType<typeof createWebMapSession>> | undefined
    const stubWork = {
      async read() {
        return EMPTY_WORK_SNAPSHOT
      },
      async readItem() {
        throw new Error('No task')
      },
      watch() {
        return { close() {} }
      },
    }
    try {
      const apiOrigin = path.join(workspace, 'api-origin')
      await cp(path.resolve(import.meta.dir, '../../test/fixtures/source-view'), apiOrigin, { recursive: true })
      runGit(apiOrigin, 'init', '--quiet')
      runGit(apiOrigin, 'config', 'core.autocrlf', 'false')
      const initialSource = await readFile(path.join(apiOrigin, 'src/orders.ts'), 'utf8')
      runGit(apiOrigin, 'add', '.')
      runGit(apiOrigin, 'commit', '--quiet', '-m', 'Initial api service')

      const superRoot = path.join(workspace, 'super')
      await cp(path.resolve(import.meta.dir, '../../test/fixtures/source-view'), superRoot, { recursive: true })
      runGit(superRoot, 'init', '--quiet')
      runGit(superRoot, 'config', 'core.autocrlf', 'false')
      runGit(superRoot, 'submodule', 'add', '--quiet', apiOrigin, 'services/api')
      await mountProjects(superRoot, ['./services/api'])
      runGit(superRoot, 'add', '.')
      runGit(superRoot, 'commit', '--quiet', '-m', 'Mount api submodule')
      const firstSuper = runGit(superRoot, 'rev-parse', 'HEAD')

      const bumpedSource = 'export const ordersVersion = 2\n'
      const checkedOutApi = path.join(superRoot, 'services/api')
      await writeFile(path.join(checkedOutApi, 'src/orders.ts'), bumpedSource)
      runGit(checkedOutApi, 'add', '.')
      runGit(checkedOutApi, 'commit', '--quiet', '-m', 'Orders v2 in submodule')
      runGit(superRoot, 'add', 'services/api')
      runGit(superRoot, 'commit', '--quiet', '-m', 'Bump api submodule gitlink')
      const secondSuper = runGit(superRoot, 'rev-parse', 'HEAD')

      const tuiRevisions = await listGromaRevisions(superRoot)
      expect(tuiRevisions.map(item => item.id)).toEqual([secondSuper, firstSuper])

      subSession = await createWebMapSession(superRoot, { scan: false, workSource: stubWork })
      const request = (url: string) => requireValue(subSession).fetch(new Request(`http://localhost${url}`))
      const revisions = (await (await request('/revisions.json')).json()) as WebRevision[]
      expect(revisions.map(item => item.id)).toEqual([secondSuper, firstSuper])

      const apiQuery = new URLSearchParams({ element: 'api::orders', file: 'api/src/orders.ts' })
      const sourceBefore = await (await request(`/source.json?${apiQuery}&revision=${firstSuper}`)).json()
      const sourceAfter = await (await request(`/source.json?${apiQuery}&revision=${secondSuper}`)).json()
      expect(sourceBefore.source).toBe(initialSource)
      expect(sourceAfter.source).toBe(bumpedSource)
      expect((await request(`/code.json?element=api::orders&revision=${secondSuper}`)).status).toBe(200)

      const diffPayload = (await (
        await request(`/world.json?from=${firstSuper}&revision=${secondSuper}`)
      ).json()) as WebPayload
      expect(diffPayload.comparison?.components['api::orders']?.status).toBe('modified')

      // A loose superproject referencing an untracked sibling repository keeps root history disabled.
      const looseRoot = path.join(workspace, 'loose-hub')
      await cp(path.resolve(import.meta.dir, '../../test/fixtures/source-view'), looseRoot, { recursive: true })
      await mountProjects(looseRoot, ['../api-origin'])
      runGit(looseRoot, 'init', '--quiet')
      runGit(looseRoot, 'add', '.')
      runGit(looseRoot, 'commit', '--quiet', '-m', 'Loose polyrepo hub')
      expect(await listGromaRevisions(looseRoot)).toEqual([])
      looseSession = await createWebMapSession(looseRoot, { scan: false, workSource: stubWork })
      const looseRevisions = await (await looseSession.fetch(new Request('http://localhost/revisions.json'))).json()
      expect(looseRevisions).toEqual([])
    } finally {
      await subSession?.close()
      await looseSession?.close()
      await rm(workspace, { recursive: true, force: true })
    }
  }))
