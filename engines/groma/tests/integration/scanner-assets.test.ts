import { expect, test } from 'bun:test'
import { cp, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { packageAssets, verifyAssets } from '../../src/features/scanning/runtime/modules/package-assets.ts'

// Windows jlink emits regular files and creating symlinks can require developer mode.
test.skipIf(process.platform === 'win32')(
  'a bundled JDK keeps its license after the original package is removed',
  async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'devkit-jlink-'))
    try {
      const stage = path.join(root, 'stage')
      const copy = path.join(root, 'installed')
      const license = 'legal/jdk.compiler/LICENSE'
      await mkdir(path.join(stage, 'legal/java.base'), { recursive: true })
      await mkdir(path.join(stage, 'legal/jdk.compiler'))
      await writeFile(path.join(stage, 'legal/java.base/LICENSE'), 'license')
      await symlink('../java.base/LICENSE', path.join(stage, license))
      await packageAssets(stage)
      expect((await lstat(path.join(stage, license))).isSymbolicLink()).toBe(true)
      const assets = await packageAssets(stage, 'bundle')
      await cp(stage, copy, { recursive: true })
      await rm(stage, { recursive: true })
      expect((await lstat(path.join(copy, license))).isFile()).toBe(true)
      expect(await readFile(path.join(copy, license), 'utf8')).toBe('license')
      await verifyAssets(copy, assets)
      await writeFile(path.join(root, 'outside'), 'unrelated')
      await symlink('../outside', path.join(copy, 'escape'))
      await expect(packageAssets(copy, 'bundle')).rejects.toThrow('outside package')
      expect(await readFile(path.join(root, 'outside'), 'utf8')).toBe('unrelated')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
)
