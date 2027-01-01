import { beforeAll, describe, expect, test } from 'bun:test'
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ScannerPlugin, ScanObservation } from '@groma/scanner'
import manifest from '../../plugins/scanners/csharp/package.json'
import { loadAnnotatedArchitecture, reconcileScanObservations } from '../../src/app/core.ts'
import { editArchitecture } from '../../src/features/authoring/edit.ts'
import { scannerFiles } from '../../src/features/scanning/runtime/modules/selection.ts'
import { createScannerSession } from '../../src/features/scanning/runtime/session.ts'
import { requireValue } from '../../src/shared/require-value.ts'
import { approveLiveScan } from './scan-review.ts'

const artifact = process.env.GROMA_TEST_CSHARP_PACKAGE
const files = ['Core/Partial.Declaration.cs', 'Core/Partial.Implementation.cs']

async function withProject(check: (root: string) => Promise<void>) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'groma-csharp-units-'))
  try {
    await cp(path.resolve(import.meta.dir, '../../test/fixtures/empty-project'), root, { recursive: true })
    await cp(path.resolve(import.meta.dir, '../../test/fixtures/csharp-operations'), root, { recursive: true })
    const git = Bun.spawn(['git', 'init', '--quiet', root], { stdout: 'ignore', stderr: 'pipe' })
    expect(await git.exited).toBe(0)
    await check(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe.skipIf(!artifact)('packaged C# partial classes', () => {
  let scanner: ScannerPlugin
  let initialScan: ScanObservation

  // Capture the worker's evidence once. Each scenario reconciles it into its own clean checkout.
  beforeAll(async () => {
    scanner = (await import(path.join(requireValue(artifact), 'dist/index.js'))).default
    await withProject(async root => {
      const inputs = await scannerFiles(root, manifest.groma.scanner)
      initialScan = requireValue(await scanner.scan(root, {}, inputs))
    })
  }, 20000)

  async function curate(root: string) {
    await reconcileScanObservations(root, [structuredClone(initialScan)])
    const initial = await loadAnnotatedArchitecture(root)
    const owners = initial.elements.filter(element => element.code.some(code => files.includes(code.file)))
    expect(owners).toHaveLength(1)
    const id = owners[0].id
    await editArchitecture(root, { id, title: 'Work processor', overview: 'Executes the work.' })
    return id
  }

  test(
    'a direct rescan preserves one curated owner and its resolved calls',
    () =>
      withProject(async root => {
        expect(initialScan.sourceUnits?.some(unit => files.every(file => unit.files.includes(file)))).toBe(true)
        expect(initialScan.invocations?.some(call => call.member === 'Step' && !call.unresolved)).toBe(true)
        await curate(root)
        const inputs = await scannerFiles(root, manifest.groma.scanner)
        const curated = await loadAnnotatedArchitecture(root)
        expect(
          (await reconcileScanObservations(root, [requireValue(await scanner.scan(root, {}, inputs))])).created,
        ).toBe(0)
        expect(await loadAnnotatedArchitecture(root)).toEqual(curated)
      }),
    20000,
  )

  test(
    'a live session attaches a newly watched declaration to the curated owner',
    () =>
      withProject(async root => {
        const id = await curate(root)
        const curated = await loadAnnotatedArchitecture(root)
        let completed: (() => void) | undefined
        const session = await createScannerSession(root, {
          onFold() {
            completed?.()
          },
        })
        try {
          await session.change({ action: 'add', source: requireValue(artifact) })
          expect(session.state.plugins.find(scanner => scanner.id === 'csharp')?.status).toBe('ready')
          expect(await loadAnnotatedArchitecture(root)).toEqual(curated)
          const changed = Promise.withResolvers<void>()
          completed = () => changed.resolve()
          const added = 'Core/Partial.Third.cs'
          await writeFile(
            path.join(root, added),
            'namespace Fixture; public partial class PartialWork { public void Finish() { } }',
          )
          await changed.promise
          await approveLiveScan(session)
          const after = await loadAnnotatedArchitecture(root)
          const matches = after.elements.filter(element => element.code.some(code => code.file === added))
          expect(matches).toHaveLength(1)
          expect(matches[0].id).toBe(id)
          expect(matches[0].title).toBe('Work processor')
          expect(new Set(matches[0].code.map(code => code.file))).toEqual(new Set([...files, added]))
        } finally {
          await session.close()
        }
      }),
    20000,
  )
})
