import { execFile } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)

/** A JDK tool of the maintainer's build JDK: from `JAVA_HOME` when it is set, otherwise from `PATH`. */
export function jdkTool(name: string): string {
  const executable = process.platform === 'win32' ? `${name}.exe` : name
  return process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', executable) : executable
}

/**
 * Assembles the package of a scanner whose `src/index.ts` runs a parser worker on a bundled Java runtime. `buildWorker`
 * writes the worker into the package's `dist/` directory, and `modules` are the Java modules that worker needs. The
 * package holds the bundled entry, the worker, a runtime for this host and a manifest for this host alone.
 */
export async function buildJvmPackage(
  pluginRoot: string,
  destination: string,
  modules: string,
  buildWorker: (dist: string) => Promise<void>,
): Promise<void> {
  await rm(destination, { recursive: true, force: true })
  // Link first so Windows can finish inspecting the new runtime while the worker compiles.
  const runtime = path.join(destination, 'dist', `${process.platform}-${process.arch}`, 'runtime')
  await mkdir(path.dirname(runtime), { recursive: true })
  await execute(jdkTool('jlink'), [
    '--add-modules',
    modules,
    '--strip-debug',
    '--no-header-files',
    '--no-man-pages',
    '--output',
    runtime,
  ])
  await buildWorker(path.join(destination, 'dist'))
  const built = await Bun.build({
    entrypoints: [path.join(pluginRoot, 'src/index.ts')],
    outdir: path.join(destination, 'src'),
    target: 'bun',
    format: 'esm',
    naming: 'index.js',
  })
  if (!built.success) throw new Error(built.logs.join('\n'))
  const manifest = JSON.parse(await readFile(path.join(pluginRoot, 'package.json'), 'utf8'))
  await writeFile(
    path.join(destination, 'package.json'),
    `${JSON.stringify(
      {
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        private: manifest.private,
        type: 'module',
        license: manifest.license,
        os: [process.platform],
        cpu: [process.arch],
        groma: { scanner: { ...manifest.groma.scanner, entry: './src/index.js' } },
      },
      null,
      2,
    )}\n`,
  )
}
