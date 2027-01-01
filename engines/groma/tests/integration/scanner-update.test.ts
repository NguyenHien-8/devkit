import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import packageJson from '../../package.json'
import { updateNpmScanners, updateScanner } from '../../src/features/scanning/runtime/modules/inventory.ts'
import {
  installScannerPackage,
  parseScannerSource,
  resolveScannerPackage,
} from '../../src/features/scanning/runtime/modules/package.ts'
import { createScannerSession } from '../../src/features/scanning/runtime/session.ts'
import { addPlugin, restorePlugin } from '../../src/features/settings/plugins/management.ts'
import { readGromaConfig, writeGromaConfig } from '../../src/infrastructure/config.ts'
import { requireValue } from '../../src/shared/require-value.ts'

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'groma-update-'))
  const name = `@example/scanner-${randomUUID()}`
  const versions: Record<string, unknown> = {}
  let metadataReads = 0
  let downloads = 0
  let held: ReturnType<typeof Promise.withResolvers<void>> | undefined
  let requested = Promise.withResolvers<void>()
  const scanLog = path.join(root, 'scans.log')
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      if (url.pathname.endsWith('.tgz')) {
        downloads++
        return new Response(Bun.file(path.join(root, path.basename(url.pathname))))
      }
      metadataReads++
      if (held) {
        requested.resolve()
        await held.promise
      }
      return Response.json({ name, versions, 'dist-tags': { latest: '2.0.0' } })
    },
  })
  const release = () => {
    held?.resolve()
    held = undefined
  }
  const close = async () => {
    release()
    await server.stop(true)
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
  try {
    await cp(path.resolve(import.meta.dir, '../../test/fixtures/flows'), root, { recursive: true })
    const pkg = path.join(root, 'package')
    await mkdir(pkg)
    for (const version of ['1.0.0', '1.1.0', '2.0.0']) {
      const manifest = {
        name,
        version,
        groma: {
          scanner: {
            id: 'sample',
            entry: './index.js',
            include: ['**/*.sample'],
            exclude: ['**/*.snap'],
            discovery: {
              technologies: ['sample'],
              rules: [],
              compatibility: { groma: version === '2.0.0' ? '^9.0.0' : packageJson.scannerHost },
            },
          },
        },
      }
      await writeFile(path.join(pkg, 'package.json'), JSON.stringify(manifest))
      await writeFile(
        path.join(pkg, 'index.js'),
        `import { appendFile } from 'node:fs/promises';
      export default { id: 'sample', async scan() {
        await appendFile(${JSON.stringify(`${scanLog}.pid`)}, process.pid + '\\n');
        await appendFile(${JSON.stringify(scanLog)}, '${version}\\n');
        return { scanner: { id: 'sample', technology: 'sample', engine: 'fixture', engineVersion: '${version}' }, roots: [], files: [], diagnostics: [] };
      } }`,
      )
      const pack = Bun.spawn(['tar', '-czf', `${version}.tgz`, 'package'], {
        cwd: root,
        stdout: 'ignore',
        stderr: 'pipe',
      })
      const error = await new Response(pack.stderr).text()
      expect(await pack.exited, error).toBe(0)
      versions[version] = { ...manifest, dist: { tarball: `${server.url.origin}/${version}.tgz` } }
    }
    await mkdir(path.join(root, 'src'), { recursive: true })
    await writeFile(path.join(root, 'src/main.sample'), 'first')
    await writeFile(path.join(root, '.gitignore'), 'cache/\npackage/\n*.tgz\n')
    expect(await Bun.spawn(['git', 'init', '--quiet', root], { stdout: 'ignore', stderr: 'pipe' }).exited).toBe(0)
    const config = {
      automaticUpdates: true,
      workSources: [],
      exclude: ['generated/**'],
      useGitignore: false,
      scanners: [
        {
          id: 'sample',
          source: `${name}@1.0.0`,
          settings: { mode: 'strict' },
          include: ['src/**/*.sample'],
          exclude: ['**/*.gen.ts'],
        },
      ],
    }
    await writeGromaConfig(root, config)
    return {
      root,
      name,
      config,
      get scans() {
        try {
          return readFileSync(scanLog, 'utf8').trim().split('\n')
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
          throw error
        }
      },
      holdRegistry: () => {
        held = Promise.withResolvers<void>()
        requested = Promise.withResolvers<void>()
        return { requested: requested.promise, release }
      },
      options: { registry: server.url.href, cacheRoot: path.join(root, 'cache') },
      metadataReads: () => metadataReads,
      downloads: () => downloads,
      close,
    }
  } catch (error) {
    await close()
    throw error
  }
}

test.concurrent('automaticUpdates false skips registry checks while installed scans and explicit updates still work', async () => {
  const f = await fixture()
  let session: Awaited<ReturnType<typeof createScannerSession>> | undefined
  try {
    await updateScanner(f.root, 'sample', `${f.name}@1.0.0`, f.options)
    const config = { ...f.config, automaticUpdates: false }
    await writeGromaConfig(f.root, config)
    const reads = f.metadataReads()
    expect(await updateNpmScanners(f.root, f.options)).toBe(false)
    session = await createScannerSession(f.root, f.options)
    await session.ready
    await session.close()
    expect(f.scans).toEqual(['1.0.0'])
    expect(f.metadataReads()).toBe(reads)
    expect(await readGromaConfig(f.root)).toEqual(config)
    await updateScanner(f.root, 'sample', undefined, f.options)
    expect(await readGromaConfig(f.root)).toEqual({
      ...config,
      scanners: [{ ...config.scanners[0], source: `${f.name}@1.1.0` }],
    })
  } finally {
    await session?.close()
    await f.close()
  }
})

test.concurrent('disabling automaticUpdates during a held check keeps the installed selection', async () => {
  const f = await fixture()
  let gate: ReturnType<typeof f.holdRegistry> | undefined
  try {
    await updateScanner(f.root, 'sample', `${f.name}@1.0.0`, f.options)
    gate = f.holdRegistry()
    const updating = updateNpmScanners(f.root, f.options)
    await gate.requested
    const config = { ...f.config, automaticUpdates: false }
    await writeGromaConfig(f.root, config)
    gate.release()
    expect(await updating).toBe(false)
    expect(await readGromaConfig(f.root)).toEqual(config)
  } finally {
    gate?.release()
    await f.close()
  }
})

test.concurrent('a one-shot CLI scan exits while its background registry check is held', async () => {
  const f = await fixture()
  let gate: ReturnType<typeof f.holdRegistry> | undefined
  let child: Bun.Subprocess<'ignore', 'pipe', 'pipe'> | undefined
  try {
    const home = path.join(f.root, 'home')
    await mkdir(home)
    await writeFile(path.join(home, '.npmrc'), `@example:registry=${f.options.registry}\n`)
    await updateScanner(f.root, 'sample', `${f.name}@1.0.0`, {
      ...f.options,
      cacheRoot: path.join(home, '.groma/cache/scanners'),
    })
    gate = f.holdRegistry()
    const cli = process.env.DEVKIT_TEST_BINARY
      ? [process.env.DEVKIT_TEST_BINARY]
      : [
          process.execPath,
          process.env.DEVKIT_TEST_CLI_BUNDLE || path.resolve(import.meta.dir, '../../../../src/app/cli.ts'),
        ]
    child = Bun.spawn([...cli, 'architecture', 'scan'], {
      cwd: f.root,
      env: { ...process.env, DEVKIT_CWD: f.root, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    expect(await child.exited, await new Response(child.stderr).text()).toBe(0)
    await gate.requested
    expect(f.scans).toEqual(['1.0.0'])
    gate.release()
    // The refresh command must adopt the compatible version and rescan exactly once.
    const deadline = Date.now() + 4000
    while (f.scans.length < 2 && Date.now() < deadline) await Bun.sleep(20)
    expect(f.scans).toEqual(['1.0.0', '1.1.0'])
    expect((await readGromaConfig(f.root)).scanners[0]?.source).toBe(`${f.name}@1.1.0`)
    // The worker logs entry before reconciliation finishes. Windows locks the detached CLI's
    // working directory until it exits. Wait for that process within the same test deadline.
    if (process.platform === 'win32') {
      const pid = Number(readFileSync(path.join(f.root, 'scans.log.pid'), 'utf8').trim().split('\n').at(-1))
      expect(pid).toBeGreaterThan(0)
      while (Date.now() < deadline) {
        try {
          process.kill(pid, 0)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error
          return
        }
        await Bun.sleep(20)
      }
      throw new Error('Background scan did not exit')
    }
  } finally {
    gate?.release()
    await child?.exited
    await f.close()
  }
})

test('CLI and Browser restore the same exact package atomically while readers see a cache miss', async () => {
  const f = await fixture()
  const home = path.join(f.root, 'home')
  const options = { ...f.options, cacheRoot: path.join(home, '.groma/cache/scanners') }
  const source = parseScannerSource(f.root, `${f.name}@1.0.0`)
  const gate = f.holdRegistry()
  const cli = process.env.DEVKIT_TEST_BINARY
    ? [process.env.DEVKIT_TEST_BINARY]
    : [
        process.execPath,
        process.env.DEVKIT_TEST_CLI_BUNDLE || path.resolve(import.meta.dir, '../../../../src/app/cli.ts'),
      ]
  try {
    await mkdir(home)
    await writeFile(path.join(home, '.npmrc'), `@example:registry=${options.registry}\n`)
    const child = Bun.spawn([...cli, 'architecture', 'plugin', 'install'], {
      cwd: f.root,
      env: { ...process.env, DEVKIT_CWD: f.root, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home },
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'pipe',
    })
    const exit = child.exited.then(async code => {
      expect(code, await new Response(child.stderr).text()).toBe(0)
    })
    await Promise.race([gate.requested, exit])
    const restoring = restorePlugin(f.root, 'sample', options)
    expect(await resolveScannerPackage(source, options.cacheRoot)).toBeUndefined()
    gate.release()
    await Promise.all([exit, restoring])
    expect(f.downloads()).toBe(1)
    const pkg = await resolveScannerPackage(source, options.cacheRoot)
    expect(pkg?.version).toBe('1.0.0')
    await rm(path.join(f.root, '1.1.0.tgz'))
    await expect(updateScanner(f.root, 'sample', `${f.name}@1.1.0`, options)).rejects.toThrow()
    expect(await readGromaConfig(f.root)).toEqual(f.config)
    expect(await resolveScannerPackage(source, options.cacheRoot)).toEqual(pkg)
    await writeFile(requireValue(pkg).entry, 'corrupt')
    await expect(resolveScannerPackage(source, options.cacheRoot)).rejects.toThrow('integrity mismatch')
  } finally {
    gate.release()
    await f.close()
  }
}, 30000)

test('a catalog name prefers the DevKit host package and fails closed on broken assets', async () => {
  const f = await fixture()
  try {
    const directory = path.join(f.root, 'host')
    const pkg = path.join(directory, 'php')
    await mkdir(pkg, { recursive: true })
    const options = { ...f.options, scannerDirectory: directory }
    const manifest = {
      name: '@groma/scanner-php',
      version: '1.0.0',
      groma: { scanner: { id: 'php', entry: './index.js', include: ['**/*.php'] } },
    }
    await writeFile(path.join(pkg, 'index.js'), 'export default {}')
    await writeFile(
      path.join(pkg, 'package.json'),
      JSON.stringify({ ...manifest, devkitAssets: { worker: 'missing' } }),
    )
    await expect(addPlugin(f.root, manifest.name, options)).rejects.toThrow()
    await writeFile(path.join(pkg, 'package.json'), JSON.stringify(manifest))
    expect((await addPlugin(f.root, manifest.name, options)).selection).toBe('./host/php')
    expect(f.metadataReads()).toBe(0)
  } finally {
    await f.close()
  }
})

test('a split C# host package verifies the worker in the runtime dependency', async () => {
  const f = await fixture()
  try {
    const name = '@groma/scanner-csharp'
    const pkg = path.join(f.root, 'csharp')
    const runtime = path.join(pkg, 'node_modules', `${name}-${process.platform}-${process.arch}`)
    await mkdir(path.join(runtime, 'worker'), { recursive: true })
    await writeFile(path.join(runtime, 'package.json'), '{}')
    const worker = path.join(runtime, 'worker/fixture')
    await writeFile(worker, 'expected')
    const manifest = {
      name,
      version: '1.0.0',
      devkitRuntime: { 'worker/fixture': new Bun.CryptoHasher('sha256').update('expected').digest('hex') },
      groma: { scanner: { id: 'csharp', entry: './index.js', include: ['**/*.cs'] } },
    }
    await writeFile(path.join(pkg, 'index.js'), 'export default {}')
    await writeFile(path.join(pkg, 'package.json'), JSON.stringify(manifest))
    const source = parseScannerSource(f.root, './csharp')
    expect((await resolveScannerPackage(source))?.id).toBe('csharp')
    await writeFile(worker, 'changed')
    await expect(resolveScannerPackage(source)).rejects.toThrow('integrity mismatch')
  } finally {
    await f.close()
  }
})

test('concurrent Git tag installs converge on one immutable commit and leave no staging directories', async () => {
  const f = await fixture()
  try {
    const directory = path.join(f.root, 'package')
    const git = (...args: string[]) => execFileSync('git', args, { cwd: directory, encoding: 'utf8' }).trim()
    git('init', '-q')
    git('add', '.')
    git(
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      '-c',
      'commit.gpgSign=false',
      'commit',
      '-qm',
      'scanner',
    )
    git('tag', 'current')
    const commit = git('rev-parse', 'HEAD')
    // Exercise the same checkout and publication as HTTPS without accessing a remote host.
    const source = {
      kind: 'git' as const,
      repository: directory,
      source: `git+${directory}#current`,
      revision: 'current',
    }
    const install = () => installScannerPackage(source, f.options.cacheRoot, f.options.registry)
    const [first, second] = await Promise.all([install(), install()])
    expect(first).toEqual(second)
    expect(first.source).toBe(`git+${directory}#${commit}`)
    expect(await readdir(f.options.cacheRoot)).toHaveLength(1)
    expect(
      await resolveScannerPackage({ ...source, source: first.source, revision: commit }, f.options.cacheRoot),
    ).toEqual(first.package)
  } finally {
    await f.close()
  }
}, 30000)
