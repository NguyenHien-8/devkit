import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadAnnotatedArchitecture } from '../../src/app/core.ts'
import { writes } from '../../src/features/authoring/authoring.ts'
import { runtimeEntry } from '../../src/features/scanning/reconciliation/scan-entrypoints.ts'
import { previewScan } from '../../src/features/scanning/reconciliation/scan-plan.ts'
import { scanBase } from '../../src/features/scanning/reconciliation/scan-storage.ts'
import { loadScannerRegistry } from '../../src/features/scanning/runtime/registry.ts'
import { createScannerSession } from '../../src/features/scanning/runtime/session.ts'
import { previewRepository, scanRepository } from '../../src/features/scanning/scanner.ts'
import { createWebSiteRouter } from '../../src/features/workspaces/web/workspace/server.ts'

async function fixture(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'devkit-scan-review-'))
  try {
    expect(await Bun.spawn(['git', 'init', '-q', root]).exited).toBe(0)
    await mkdir(join(root, 'groma'))
    await mkdir(join(root, 'plugin'))
    await writeFile(join(root, 'groma/index.md'), '---\nokf_version: "0.3"\n---\n')
    await writeFile(
      join(root, 'groma/project.md'),
      '---\ntype: Groma Project\ntitle: Shop\ngroma:\n  profile: architecture\n---\nShop orders.\n',
    )
    const include = ['**/*.sample']
    await writeFile(
      join(root, 'groma/config.json'),
      JSON.stringify({ scanners: [{ id: 'sample', source: './plugin', include }] }),
    )
    await writeFile(
      join(root, 'plugin/package.json'),
      JSON.stringify({
        name: 'sample',
        version: '1.0.0',
        groma: { scanner: { id: 'sample', entry: './index.js', include } },
      }),
    )
    await writeFile(
      join(root, 'plugin/index.js'),
      `export default { id: 'sample', async scan(root, options, files) {
      if (files.includes('broken.sample')) throw new Error('tooling unavailable')
      return { schemaVersion: 1, scanner: { id:'sample', technology:'sample', engine:'sample', engineVersion:'1.0.0' },
        roots:[{ id:'app', kind:'project', name:'Shop' }], files:files.map(file => ({ file, roots:['app'], symbols:[] })), diagnostics:[] }
    }}`,
    )
    await writeFile(join(root, 'one.sample'), 'one')
    await writeFile(join(root, 'two.sample'), 'two')
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function snapshot(root: string) {
  const result: Record<string, unknown> = {}
  for (const file of await readdir(root, { recursive: true })) {
    if (file.startsWith('.git')) continue
    const name = join(root, file)
    const info = await stat(name)
    result[file] = info.isDirectory() ? null : [info.mtimeMs, await readFile(name, 'utf8')]
  }
  return result
}

test('development tools are code evidence without a runtime boundary', () => {
  for (const file of ['build.ts', 'scripts/package.ts', 'test/worker.ts', 'lib/setup.spec.ts', 'tools/run.js']) {
    expect(runtimeEntry(file)).toBe(false)
  }
  expect(runtimeEntry('src/app/cli.ts', 'scripts/build.ts')).toBe(false)
  expect(runtimeEntry('src/app/cli.ts', 'package.json')).toBe(true)
  expect(runtimeEntry('Example.mq5')).toBe(true)
  expect(runtimeEntry('examples/Example.mq5')).toBe(false)
  expect(runtimeEntry('exe/inspect', 'tool.gemspec')).toBe(true)
  expect(runtimeEntry('apps/tool/lib/tool/cli.ex', 'apps/tool/mix.exs')).toBe(true)
  expect(runtimeEntry('tools/tool.rb', 'tools/tool.gemspec')).toBe(false)
})

test('preview groups unowned files only with approval, detects stale sources and serializes competing writers', () =>
  fixture(async root => {
    const before = await snapshot(root)
    const plan = await previewRepository(root)
    expect(plan.preview.unassigned).toEqual(['one.sample', 'two.sample'])
    const assignment = { files: plan.preview.unassigned, parent: 'shop', title: 'Orders' }
    await expect(plan.assign({ ...assignment, files: ['../other.sample'] })).rejects.toThrow('unassigned')
    const grouped = await plan.assign(assignment)
    expect(grouped.preview.added.some(file => file.endsWith('/orders.md'))).toBe(true)
    expect(await snapshot(root)).toEqual(before)
    await writeFile(join(root, 'one.sample'), 'new')
    await expect(grouped.apply()).rejects.toThrow('changed')
    const current = await (await previewRepository(root)).assign(assignment)
    const results = await Promise.allSettled([current.apply(), current.apply()])
    expect(results.filter(item => item.status === 'fulfilled')).toHaveLength(1)
    const world = await loadAnnotatedArchitecture(root)
    expect(world.elements.filter(item => item.kind === 'component').map(item => item.id)).toEqual(['orders'])
    const saved = await snapshot(root)
    await scanRepository(root)
    expect(await snapshot(root)).toEqual(saved)
    await writeFile(join(root, 'broken.sample'), '')
    const failed = await snapshot(root)
    const broken = await previewRepository(root)
    expect(broken.preview.failures.join()).toContain('tooling unavailable')
    await expect(broken.apply()).rejects.toThrow('failures')
    await scanRepository(root)
    expect(await snapshot(root)).toEqual(failed)
  }))

test('apply rejects edited OKF or invalid config and restores prior files after a failed multi-record write', () =>
  fixture(async root => {
    const plan = await previewRepository(root)
    const profile = join(root, 'groma/project.md')
    const edited = `${await readFile(profile, 'utf8')}\nCurated.\n`
    await writeFile(profile, edited)
    await expect(plan.apply()).rejects.toThrow('changed')
    const base = await scanBase(root, await loadScannerRegistry(root))
    const invalid = new Map(base.before)
    invalid.set('project.md', Buffer.from('invalid'))
    invalid.set('systems/new/system.md', Buffer.from('invalid'))
    await expect(base.persist(invalid, [], async () => true)).rejects.toThrow()
    expect(await readFile(profile, 'utf8')).toBe(edited)
    expect(await readdir(join(root, 'groma'))).not.toContain('systems')
    await writeFile(join(root, 'groma/config.json'), '{')
    await expect(previewRepository(root)).rejects.toThrow()
  }))

test('Browser isolates approvals, rechecks permissions, discards and applies a reviewed group', () =>
  fixture(async root => {
    let allowed = true
    const site = await createWebSiteRouter(root, { canScan: async () => allowed })
    try {
      const before = await snapshot(root)
      await site.open()
      const request = (action?: string, id?: string, data = {}) =>
        site.fetch(
          new Request(
            'http://localhost/scan',
            action
              ? {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ action, id, ...data }),
                }
              : {},
          ),
        )
      const first = await (await request('scan')).json()
      expect(first.autoApply).toBe(false)
      expect(first.live).toBe(true)
      expect((await request('apply', 'other-project')).status).toBe(409)
      expect((await request('discard', first.preview.id)).status).toBe(200)
      expect((await request('apply', first.preview.id)).status).toBe(409)
      const { preview } = await (await request('scan')).json()
      const assigned = await (
        await request('assign', preview.id, { files: preview.unassigned, parent: 'shop', title: 'Orders' })
      ).json()
      expect(await snapshot(root)).toEqual(before)
      allowed = false
      expect((await request('apply', assigned.preview.id)).status).toBe(403)
      expect((await request()).status).toBe(403)
      allowed = true
      expect((await request('apply', assigned.preview.id)).status).toBe(200)
      expect((await loadAnnotatedArchitecture(root)).elements.some(item => item.id === 'orders')).toBe(true)
      expect((await request('apply', assigned.preview.id)).status).toBe(409)
    } finally {
      await site.close()
    }
  }))

test('an explicit draft claim can accept one ordinary source file without claiming its neighbor', () =>
  fixture(async root => {
    await writes.draft(
      root,
      '---\ntitle: Shipping\n---\n\n## Parts\n\n- **Depot** (system)\n  - **Worker** (container)\n    - **Report** (component)\n',
    )
    const scan = await previewRepository(root, { id: 'report', found: ['one.sample'] })
    expect(scan.accepted?.id).toBe('report')
    expect(scan.preview.unassigned).toEqual(['two.sample'])
    await scan.apply()
    const world = await loadAnnotatedArchitecture(root)
    expect(world.elements.find(item => item.id === 'report')?.code.map(item => item.file)).toEqual(['one.sample'])
  }))

test('Live Scan defaults to preview, resumes after pause and only applies future edits with consent', () =>
  fixture(async root => {
    const session = await createScannerSession(root, { scan: false })
    try {
      await session.ready
      const waitFor = async (predicate: () => boolean) => {
        const deadline = Date.now() + 3000
        while (!predicate() && Date.now() < deadline) await Bun.sleep(25)
        expect(predicate()).toBe(true)
      }
      await writeFile(join(root, 'one.sample'), 'preview')
      await waitFor(() => !!session.scanState().preview)
      expect((await loadAnnotatedArchitecture(root)).elements).toHaveLength(0)
      await session.review({ action: 'settings', live: false, autoApply: false })
      await session.review({ action: 'scan' })
      await writeFile(join(root, 'two.sample'), 'paused')
      await session.review({ action: 'settings', live: true, autoApply: true })
      await writeFile(join(root, 'one.sample'), 'apply')
      await waitFor(() => session.scanState().message === 'Live changes applied')
      expect((await loadAnnotatedArchitecture(root)).elements.map(item => item.id)).toEqual(['shop'])
      expect(session.scanState().preview).toBeUndefined()
    } finally {
      await session.close()
    }
  }))

test('reuses successful observations for duplicate events but reruns dirty inputs, explicit scans and failures', () =>
  fixture(async root => {
    const registry = await loadScannerRegistry(root)
    let starts = 0
    const scan = (files?: string[]) =>
      previewScan(root, registry, {
        files,
        progress(event) {
          if (event.type === 'start') starts++
        },
      })
    const first = await scan()
    expect(starts).toBe(1)
    expect((await scan(['one.sample'])).batch.observations).toEqual(first.batch.observations)
    expect(starts).toBe(1)
    await writeFile(join(root, 'one.sample'), 'dirty')
    await scan(['one.sample'])
    expect(starts).toBe(2)
    await scan(['one.sample'])
    expect(starts).toBe(2)
    await scan(['two.sample'])
    expect(starts).toBe(3)
    await scan()
    expect(starts).toBe(4)
    await writeFile(join(root, 'broken.sample'), 'fail')
    for (let attempt = 0; attempt < 2; attempt++) {
      expect((await scan(['broken.sample'])).batch.failures.length).toBeGreaterThan(0)
    }
    expect(starts).toBe(6)
  }))
