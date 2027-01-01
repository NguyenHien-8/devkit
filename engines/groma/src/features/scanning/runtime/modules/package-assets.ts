import { createHash } from 'node:crypto'
import { copyFile, open, readdir, realpath, rename, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

export async function containedFile(root: string, file: string) {
  return resolveInside(await realpath(root), file)
}

async function resolveInside(root: string, file: string) {
  const resolved = await realpath(file)
  const relative = path.relative(root, resolved)
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`scanner asset outside package: ${file}`)
  return resolved
}

async function digest(file: string) {
  const hash = createHash('sha256')
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.allocUnsafe(128 * 1024)
    for (;;) {
      const { bytesRead } = await handle.read(buffer)
      if (!bytesRead) break
      hash.update(buffer.subarray(0, bytesRead))
    }
  } finally {
    await handle.close()
  }
  return hash.digest('hex')
}

// Cover the package's own workers, libraries and adapters. Dependencies have a separate package manager lock.
export async function packageAssets(
  root: string,
  mode: 'inspect' | 'bundle' = 'inspect',
  directory = '',
): Promise<Record<string, string>> {
  const assets: Record<string, string> = Object.create(null)
  for (const item of await readdir(path.join(root, directory), { withFileTypes: true })) {
    if (item.name === '.git' || item.name === 'node_modules') continue
    const name = path.posix.join(directory, item.name)
    if (item.isDirectory()) Object.assign(assets, await packageAssets(root, mode, name))
    else {
      const file = path.join(root, name)
      if (item.isSymbolicLink()) {
        const target = await containedFile(root, file)
        // jlink shares legal files by relative link. Copies can point back at the original image.
        if (mode === 'bundle') {
          await unlink(file)
          await copyFile(target, file)
        }
      }
      assets[name] = await digest(file)
    }
  }
  return assets
}

export async function verifyAssets(root: string, assets: Record<string, string>) {
  const canonical = await realpath(root)
  const pending = Object.entries(assets).values()
  async function checkFiles() {
    for (const [name, expected] of pending) {
      const file = await resolveInside(canonical, path.resolve(root, name))
      if ((await digest(file)) !== expected) throw new Error(`scanner integrity mismatch: ${name}`)
    }
  }
  // Bound open file handles even for SDKs containing hundreds of runtime libraries.
  await Promise.all(Array.from({ length: 4 }, checkFiles))
}

// The C# adapter ships separately from its optional, host-specific runtime. npm can hoist it.
export function csharpRuntime(root: string) {
  const name = `@groma/scanner-csharp-${process.platform}-${process.arch}`
  return path.dirname(createRequire(path.join(root, 'package.json')).resolve(`${name}/package.json`))
}

// Windows file indexing can hold a freshly linked worker open briefly.
export async function publishDirectory(stage: string, destination: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(stage, destination)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (process.platform !== 'win32' || attempt >= 50 || (code !== 'EPERM' && code !== 'EBUSY')) throw error
      await Bun.sleep(100)
    }
  }
}
