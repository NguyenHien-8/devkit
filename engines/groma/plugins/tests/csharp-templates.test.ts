import { expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ScannerPlugin } from '@groma/scanner'
import manifest from '../../plugins/scanners/csharp/package.json'
import { scannerFiles } from '../../src/features/scanning/runtime/modules/selection.ts'
import { requireValue } from '../../src/shared/require-value.ts'

const artifact = process.env.GROMA_TEST_CSHARP_PACKAGE
const packaged = artifact ? test.concurrent : test.skip

packaged(
  'C# reads authored Razor and Blazor code at its template lines',
  async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'groma-razor-'))
    try {
      const sources = {
        'Shop.csproj':
          '<Project Sdk="Microsoft.NET.Sdk.Web"><ItemGroup><Content Remove="Ignored.razor" /></ItemGroup></Project>',
        'Program.cs': 'System.Console.WriteLine("Shop"); static class Prices { public static int Total() => 5; }',
        'View.cshtml': `@* @functions { int Hidden() => 0; } *@
<h1>@Title()</h1>
@functions {
    string Title() => Prices.Total().ToString();
}`,
        'Cart.razor': `<p>@@code { void Hidden() {} } @Count()</p>
@code {
    public int Count() => Prices.Total();
}`,
        'Banner.razor': '<p>Sale</p>',
        'Ignored.razor': '@code {',
      }
      for (const [file, text] of Object.entries(sources)) await writeFile(path.join(root, file), text)
      expect(await Bun.spawn(['git', 'init', '--quiet', root]).exited).toBe(0)
      const scanner: ScannerPlugin = (await import(path.join(requireValue(artifact), 'dist/index.js'))).default
      const selected = await scannerFiles(root, manifest.groma.scanner)
      const listed = await requireValue(scanner.listSourceFiles).call(scanner, root, {}, selected)
      expect(listed).toContain('View.cshtml')
      expect(listed).toContain('Cart.razor')
      const scan = requireValue(await scanner.scan(root, {}, selected))
      const files = ['Banner.razor', 'Cart.razor', 'Program.cs', 'View.cshtml']
      expect(scan.files.map(source => source.file)).toEqual(files)
      expect(scan.entryPoints).toMatchObject([{ file: 'Program.cs', files }])
      const viewWarnings = scan.diagnostics.filter(item => item.file === 'View.cshtml' && item.severity === 'warning')
      expect(viewWarnings).toHaveLength(0)
      const members = [
        { file: 'View.cshtml', name: 'Title', line: 4, callLine: 2 },
        { file: 'Cart.razor', name: 'Count', line: 3, callLine: 1 },
      ]
      const outline = await requireValue(scanner.readCodeStructure).call(
        scanner,
        root,
        members.map(({ file }) => ({ file, symbols: [] })),
      )
      const total = requireValue(
        requireValue(scan.operations).find(
          operation => operation.file === 'Program.cs' && operation.name.includes('Total'),
        ),
      )
      for (const { file, name, line, callLine } of members) {
        expect(
          requireValue(scan.files.find(source => source.file === file)).symbols?.map(symbol => symbol.name),
        ).toEqual([name])
        const method = requireValue(
          requireValue(scan.operations).find(operation => operation.file === file && operation.name === name),
        )
        expect(method.tokens).toBeUndefined()
        expect(requireValue(scan.invocations).find(call => call.targets.includes(method.id))?.line).toBe(callLine)
        const call = requireValue(scan.invocations).find(call => call.source === method.id)
        expect(call).toMatchObject({ targets: [total.id], line, unresolved: false })
        expect(requireValue(outline.find(source => source.file === file)).declarations).toMatchObject([
          { name, line, kind: 'function' },
        ])
      }
      expect(requireValue(scan.operations).some(operation => operation.file === 'Banner.razor')).toBeFalse()

      await writeFile(path.join(root, 'Start.razor'), '@code { public static void Main() {} }')
      const onlyTemplate = requireValue(await scanner.scan(root, {}, ['Shop.csproj', 'Start.razor']))
      expect(onlyTemplate.files).toMatchObject([{ file: 'Start.razor', symbols: [{ name: 'Main' }] }])
      expect(onlyTemplate.entryPoints).toEqual([])

      await writeFile(path.join(root, 'Program.cs'), 'class Program { public static void Main() {} }')
      const app = await scanner.scan(root, {}, ['Shop.csproj', 'Program.cs', 'Start.razor'])
      expect(app?.entryPoints).toMatchObject([{ file: 'Program.cs', files: ['Program.cs', 'Start.razor'] }])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
  60000,
)
