import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { scannerRepository } from '../package-metadata.ts'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('./', import.meta.url))
const sdkVersion = '3.14.5'

/** Build only: the native executable embeds analyzer and a Dart runtime, so scans need neither SDK nor dependencies. */
export async function buildPackage(destination: string): Promise<void> {
  const executable = Bun.which('dart')
  if (!executable) throw new Error(`Building the Dart scanner requires Dart SDK ${sdkVersion} on PATH.`)
  const dart = await realpath(executable)
  const version = (await execute(dart, ['--version'])).stdout
  if (!version.includes(`version: ${sdkVersion} `))
    throw new Error(`Dart scanner build requires SDK ${sdkVersion}; found ${version.trim()}`)
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'groma-dart-build-'))
  try {
    await cp(path.join(root, 'worker'), temporary, {
      recursive: true,
      filter: source => path.basename(source) !== '.dart_tool',
    })
    await execute(dart, ['pub', 'get', '--enforce-lockfile'], { cwd: temporary })
    await execute(dart, ['analyze', '--fatal-infos'], { cwd: temporary })
    const assets = path.join(destination, 'dist', `${process.platform}-${process.arch}`)
    await mkdir(assets, { recursive: true })
    await execute(
      dart,
      [
        'compile',
        'exe',
        'bin/main.dart',
        '-o',
        path.join(assets, process.platform === 'win32' ? 'worker.exe' : 'worker'),
      ],
      { cwd: temporary },
    )
    const bundle = await Bun.build({
      entrypoints: [path.join(root, 'src/index.ts')],
      outdir: path.join(destination, 'src'),
      target: 'bun',
      format: 'esm',
      naming: 'index.js',
    })
    if (!bundle.success) throw new AggregateError(bundle.logs, 'Dart adapter build failed')
    const { dependencies: _, ...manifest } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
    await writeFile(
      path.join(destination, 'package.json'),
      `${JSON.stringify(
        {
          ...manifest,
          os: [process.platform],
          cpu: [process.arch],
          repository: scannerRepository('dart'),
          publishConfig: { access: 'public' },
          files: ['src', 'dist', 'README.md'],
          groma: { scanner: { ...manifest.groma.scanner, entry: './src/index.js' } },
        },
        null,
        2,
      )}\n`,
    )
    await cp(
      path.join(root, '../../../../../docs/architecture/scanners/dart/index.md'),
      path.join(destination, 'README.md'),
    )
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const destination = path.resolve(process.argv[2] ?? path.join(root, 'dist/package'))
  await buildPackage(destination)
  await cp(path.join(destination, 'dist'), path.join(root, 'dist'), { recursive: true })
  console.log(destination)
}
