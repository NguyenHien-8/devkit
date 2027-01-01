import { join, resolve } from 'node:path'
import { browserRenderer } from '../src/features/visualization/web/renderer-asset.ts'

// Ask TypeScript to follow imports (including types and dynamic imports) from real
// entrypoints. Workers and the browser renderer are built as separate programs.
const root = resolve(import.meta.dir, '..')
const files = (pattern: string) => [...new Bun.Glob(pattern).scanSync({ cwd: root })]
const result = Bun.spawnSync(
  [
    process.execPath,
    'run',
    'tsc',
    '--ignoreConfig',
    '--module',
    'preserve',
    '--moduleResolution',
    'bundler',
    '--listFilesOnly',
    '--types',
    'bun,node',
    'index.ts',
    'src/features/model/references.ts',
    'scripts/build.ts',
    'src/features/validation/architecture-findings-worker.ts',
    'src/features/scanning/runtime/scan-thread-worker.ts',
    browserRenderer.entry,
    ...files('tests/**/*.test.ts'),
  ],
  { cwd: root, stderr: 'inherit' },
)
if (!result.success) throw new Error(result.stdout.toString() || 'Could not resolve architecture modules')
const reachable = new Set(
  result.stdout
    .toString()
    .trim()
    .split(/\r?\n/)
    .map(file => resolve(root, file)),
)
const unused = files('src/**/*.ts').filter(file => !reachable.has(join(root, file)))
if (unused.length) throw new Error(`Unreachable architecture modules: ${unused.sort().join(', ')}`)
