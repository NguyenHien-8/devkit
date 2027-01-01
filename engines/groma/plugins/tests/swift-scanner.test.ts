import { expect, test } from 'bun:test'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ScannerPlugin } from '@groma/scanner'
import { buildPackage, prepareWindowsSwiftPackage } from '../../plugins/scanners/swift/build.ts'
import manifest from '../../plugins/scanners/swift/package.json'
import { loadAnnotatedArchitecture, reconcileScanObservations } from '../../src/app/core.ts'
import { editArchitecture } from '../../src/features/authoring/edit.ts'
import { discoverScanners } from '../../src/features/scanning/runtime/modules/discovery.ts'
import { addScanner } from '../../src/features/scanning/runtime/modules/inventory.ts'
import { scannerFiles } from '../../src/features/scanning/runtime/modules/selection.ts'
import { loadScannerRegistry } from '../../src/features/scanning/runtime/registry.ts'
import { createScannerSession } from '../../src/features/scanning/runtime/session.ts'
import { copiesOf, detectDuplicatedLogic } from '../../src/features/validation/architecture-findings.ts'
import { requireValue } from '../../src/shared/require-value.ts'
import { approveLiveScan } from './scan-review.ts'

/** The files Groma hands the scanner: those its package's include list names, less its default exclusions. */
const swiftFiles = (root: string) => scannerFiles(root, manifest.groma.scanner)

async function setup(fixture = 'swift-source') {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'groma-swift-test-'))
  const root = path.join(temporary, 'project')
  const artifact = path.join(temporary, 'scanner')
  await cp(path.resolve(import.meta.dir, '../../test/fixtures/empty-project'), root, { recursive: true })
  await cp(path.resolve(import.meta.dir, `../../test/fixtures/${fixture}`), root, { recursive: true })
  const init = Bun.spawn(['git', 'init', '--quiet', root], { stderr: 'pipe' })
  expect(await init.exited, await new Response(init.stderr).text()).toBe(0)
  if (process.env.GROMA_TEST_SWIFT_PACKAGE)
    await cp(process.env.GROMA_TEST_SWIFT_PACKAGE, artifact, { recursive: true })
  else await buildPackage(artifact)
  const scanner: ScannerPlugin = (await import(path.join(artifact, 'src/index.js'))).default
  return { temporary, root, artifact, scanner }
}

test.concurrent('the Windows SwiftPM package keeps an existing build directory', async () => {
  const packageRoot = await mkdtemp(path.join(os.tmpdir(), 'groma-swift-pm-'))
  const marker = path.join(packageRoot, '.build', 'marker')
  const stale = path.join(packageRoot, 'worker', 'stale.swift')
  const sourceManifest = path.resolve(import.meta.dir, '../../plugins/scanners/swift/Package.swift')
  await mkdir(path.dirname(marker), { recursive: true })
  await mkdir(path.dirname(stale), { recursive: true })
  await writeFile(marker, 'keep')
  await writeFile(stale, 'stale')
  try {
    await prepareWindowsSwiftPackage(packageRoot)
    expect(await readFile(marker, 'utf8')).toBe('keep')
    expect(await readFile(path.join(packageRoot, 'Package.swift'), 'utf8')).toBe(await readFile(sourceManifest, 'utf8'))
    expect(await Bun.file(path.join(packageRoot, 'worker', 'main.swift')).exists()).toBe(true)
    expect(await Bun.file(stale).exists()).toBe(false)
  } finally {
    await rm(packageRoot, { recursive: true, force: true })
  }
})

test.concurrent('Swift package preserves uncertainty, closure ownership and UTF-16 source positions', async () => {
  const { temporary, root, scanner } = await setup()
  try {
    expect((await discoverScanners(root)).recommendations.some(scanner => scanner.id === 'swift')).toBe(true)
    const files = await swiftFiles(root)
    await scanner.checkReadiness?.(root, {}, files)
    const scan = requireValue(await scanner.scan(root, {}, files))
    expect(scan.files.map(file => file.file)).toEqual(['Ledger.swift', 'Other.swift'])
    expect(await scanner.scan(root, {}, files)).toEqual(scan)
    const source = await readFile(path.join(root, 'Ledger.swift'), 'utf8')
    const adjusted = requireValue(requireValue(scan.operations).find(operation => operation.name === 'Ledger.adjusted'))
    expect(adjusted.position).toBe(source.indexOf('public func adjusted'))
    const call = requireValue(
      requireValue(scan.invocations).find(call => call.position === source.indexOf('unavailable(item)')),
    )
    const caller = requireValue(requireValue(scan.operations).find(operation => operation.id === call.source))
    expect(caller.position).toBe(source.indexOf('{ item in'))
    expect(caller.tokens).toBeUndefined()
    expect(requireValue(scan.invocations).every(call => call.unresolved && call.targets.length === 0)).toBe(true)

    const outlines = await requireValue(scanner.readCodeStructure).call(scanner, root, [
      { file: 'Ledger.swift', symbols: ['Ledger', 'transform'] },
    ])
    const ledger = requireValue(outlines[0].declarations.find(declaration => declaration.name === 'Ledger'))
    expect(ledger.kind).toBe('type')
    if (ledger.kind !== 'type') throw new Error('Expected a type outline')
    expect(ledger.entry).toBe(true)
    expect(ledger.members.find(member => member.name === 'init')?.visibility).toBe('public')
    expect(ledger.members.find(member => member.name === 'local')?.visibility).toBe('private')
    expect(ledger.members.find(member => member.name === 'extended')?.visibility).toBe('public')
    expect(ledger.members.some(member => ['nested', 'computed'].includes(member.name))).toBe(false)
    expect(outlines[0].declarations.find(declaration => declaration.name === 'transform')?.kind).toBe('function')

    await reconcileScanObservations(root, [scan])
    const model = await loadAnnotatedArchitecture(root)
    const owner = requireValue(model.elements.find(element => element.code.some(code => code.file === 'Ledger.swift')))
    await editArchitecture(root, { id: owner.id, title: 'Curated source owner' })
    const curated = await loadAnnotatedArchitecture(root)
    expect((await reconcileScanObservations(root, [scan])).created).toBe(0)
    expect(await loadAnnotatedArchitecture(root)).toEqual(curated)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}, 60000)

test.concurrent('Swift comparable bodies normalize bindings while retaining member and literal differences', async () => {
  const { temporary, root, scanner } = await setup()
  try {
    const scan = requireValue(await scanner.scan(root, {}, await swiftFiles(root)))
    const tokens = (name: string) =>
      requireValue(requireValue(requireValue(scan.operations).find(operation => operation.name === name)).tokens)
    expect(tokens('Ledger.adjusted')).toEqual(tokens('duplicate'))
    expect(tokens('duplicate')).toEqual(tokens('transform'))
    expect(tokens('duplicate')).not.toEqual(tokens('changed'))
    const findings = detectDuplicatedLogic([scan], new Map(scan.files.map(file => [file.file, file.file])))
    expect(
      findings.some(
        finding => finding.match === 'exact' && new Set(finding.instances.map(instance => instance.file)).size === 2,
      ),
    ).toBe(true)
    // The outline row of a signature spread over several lines still shows the copies of its body.
    // A Windows checkout ends the fixture's lines with CRLF.
    const other = (await readFile(path.join(root, 'Other.swift'), 'utf8')).split(/\r?\n/)
    expect(copiesOf(findings, 'Other.swift', other.indexOf('func wrapped(') + 1, 'wrapped')).toBeDefined()
    expect(tokens('access')).not.toEqual(tokens('otherAccess'))
    expect(tokens('access')).toContain('local:0')
    expect(tokens('access')).toContain('first')
    const shadow = tokens('shadow')
    expect(shadow.slice(shadow.lastIndexOf('external'))).toEqual(['external', '(', 'local:0', ')'])
    const conditional = tokens('conditional')
    expect(conditional.slice(conditional.lastIndexOf('external'), -1)).toEqual(['external', '(', 'local:0', ')'])
    expect(tokens('captured')).not.toContain('alias')
    expect(requireValue(scan.operations).filter(operation => operation.name === 'platform')).toHaveLength(2)
    const comparable = requireValue(scan.operations).filter(operation => operation.tokens)
    expect(
      comparable.every(
        operation =>
          requireValue(operation.startLine) > 0 && requireValue(operation.endLine) >= requireValue(operation.startLine),
      ),
    ).toBe(true)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}, 60000)

test.concurrent('Swift outlines follow namespaces and nested extensions, and entries follow their executables', async () => {
  const { temporary, root, scanner } = await setup('swift-shapes')
  try {
    const scan = requireValue(await scanner.scan(root, {}, await swiftFiles(root)))
    expect(scan.files.map(file => file.file)).toEqual([
      'Future.swift',
      'Legacy/AppDelegate.swift',
      'Namespaces.swift',
      'Sources/Echo/main.swift',
      'Sources/TCPClient/Client.swift',
    ])
    expect(requireValue(scan.entryPoints).map(entry => `${entry.file}=${entry.name}`)).toEqual([
      'Legacy/AppDelegate.swift=AppDelegate',
      'Sources/Echo/main.swift=Echo',
      'Sources/TCPClient/Client.swift=TCPClient',
    ])
    expect(scan.files.flatMap(file => file.symbols.map(symbol => symbol.name))).toContain('Editor.Store.load.helper')
    expect(requireValue(scan.operations).find(operation => operation.name === 'Handle.deinit')?.tokens).toBeDefined()

    const outline = await requireValue(scanner.readCodeStructure).call(scanner, root, [
      { file: 'Namespaces.swift', symbols: [] },
    ])
    expect(
      outline[0].declarations.map(
        declaration =>
          `${declaration.name}[${declaration.visibility}]` +
          (declaration.kind === 'type' ? `{${declaration.members.map(member => member.name).join(',')}}` : ''),
      ),
    ).toEqual([
      'Editor[public]{}',
      'Editor.Store[public]{save,load}',
      'Outer[public]{}',
      'Outer.Inner[public]{own,added}',
      'Box[public]{sum}',
      'Array[internal]{total}',
      'Logged[public]',
      'Handle[internal]{deinit}',
      'default[internal]',
    ])
    expect(
      await requireValue(scanner.readCodeStructure).call(scanner, root, [
        { file: 'Sources/Echo/main.swift', symbols: [] },
      ]),
    ).toEqual([])
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}, 60000)

test.concurrent('installed Swift package runs without SDKs and excludes source through the shared registry', async () => {
  const { temporary, root, artifact, scanner } = await setup()
  try {
    const home = path.join(temporary, 'home')
    const bin = path.join(temporary, 'bin')
    await mkdir(home)
    await mkdir(bin)
    const before = await readFile(path.join(root, 'Ledger.swift'), 'utf8')
    const files = JSON.stringify(await swiftFiles(root))
    const runner = path.join(temporary, 'run.mjs')
    await writeFile(
      runner,
      `
      globalThis.fetch = () => { throw new Error('Unexpected scan network access') };
      if (Bun.which('swift') || Bun.which('swiftc')) throw new Error('Swift SDK must not be on PATH');
      const scanner = (await import(${JSON.stringify(path.join(artifact, 'src/index.js'))})).default;
      await scanner.checkReadiness(${JSON.stringify(root)}, {}, ${files});
      const first = await scanner.scan(${JSON.stringify(root)}, {}, ${files});
      const next = await scanner.scan(${JSON.stringify(root)}, {}, ${files});
      if (JSON.stringify(first) !== JSON.stringify(next)) throw new Error('Unstable evidence');
      console.log(first.files.length);
    `,
    )
    const child = Bun.spawn([process.execPath, runner], {
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        PATH: bin,
        HOME: home,
        USERPROFILE: home,
        SystemRoot: process.env.SystemRoot ?? '',
        TMPDIR: temporary,
        TEMP: temporary,
        TMP: temporary,
        DYLD_PRINT_LIBRARIES: '1',
      },
    })
    const [output, errors, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    expect(code, errors).toBe(0)
    expect(output.trim()).toBe('2')
    expect(errors).not.toContain('.xctoolchain/')
    expect(await readFile(path.join(root, 'Ledger.swift'), 'utf8')).toBe(before)

    await addScanner(root, artifact)
    const configPath = path.join(root, 'groma/config.json')
    const config = JSON.parse(await readFile(configPath, 'utf8'))
    // The entry holds the package defaults, which exclude Pods and Carthage, and restores Carthage.
    const scanners = config.scanners.map((entry: { exclude: string[] }) => ({
      ...entry,
      exclude: [...entry.exclude, '!Carthage/'],
    }))
    await writeFile(configPath, JSON.stringify({ scanners, exclude: ['Other.swift', 'Excluded.swift'] }))
    await writeFile(path.join(root, 'Excluded.swift'), 'func bad(')
    await mkdir(path.join(root, 'Pods'))
    await writeFile(path.join(root, 'Pods/Bad.swift'), 'func bad(')
    await mkdir(path.join(root, 'Carthage'))
    await writeFile(path.join(root, 'Carthage/Restored.swift'), 'func restored() {}\n')
    await writeFile(path.join(root, '.gitignore'), 'Ignored.swift\n')
    await writeFile(path.join(root, 'Ignored.swift'), 'func bad(')
    const registry = await loadScannerRegistry(root)
    const batch = await registry.collectObservations(root)
    expect(batch.failures).toHaveLength(0)
    expect(batch.observations[0].files.map(file => file.file)).toEqual(['Carthage/Restored.swift', 'Ledger.swift'])
    expect(registry.watchesFile('New.swift')).toBe(true)
    await writeFile(path.join(root, 'Ledger.swift'), 'func broken(')
    await expect(scanner.scan(root, {}, ['Ledger.swift'])).rejects.toThrow('SWIFT_SOURCE_INVALID')
    await writeFile(path.join(root, 'Ledger.swift'), new Uint8Array([0x2f, 0x2f, 0xe9, 0x0a]))
    await expect(scanner.scan(root, {}, ['Ledger.swift'])).rejects.toThrow(/SWIFT_SOURCE_INVALID[\s\S]*Ledger\.swift/)
    const failed = await registry.collectObservations(root)
    expect(failed.observations).toHaveLength(0)
    expect(failed.failures).toHaveLength(1)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}, 60000)

test.concurrent('Swift edits and new files refresh the installed scanner session', async () => {
  const { temporary, root, artifact } = await setup()
  let completed: (() => void) | undefined
  const session = await createScannerSession(root, {
    onFold() {
      completed?.()
    },
  })
  try {
    await session.change({ action: 'add', source: artifact })
    await approveLiveScan(session, 'Ledger.swift')
    const before = await loadAnnotatedArchitecture(root)
    const owner = requireValue(before.elements.find(element => element.code.some(code => code.file === 'Ledger.swift')))
    for (const file of ['Ledger.swift', 'New.swift']) {
      const changed = Promise.withResolvers<void>()
      completed = () => changed.resolve()
      await writeFile(path.join(root, file), 'func replacement() { external() }\n')
      await changed.promise
      await approveLiveScan(session, file)
      const next = await loadAnnotatedArchitecture(root)
      expect(next.elements.filter(element => element.code.some(code => code.file === file))).toHaveLength(1)
      expect(
        requireValue(next.elements.find(element => element.code.some(code => code.file === 'Ledger.swift'))).id,
      ).toBe(owner.id)
    }
  } finally {
    await session.close()
    await rm(temporary, { recursive: true, force: true })
  }
}, 60000)
