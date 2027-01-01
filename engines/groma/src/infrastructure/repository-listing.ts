import { existsSync, lstatSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { inside, scanSource } from '../../../../shared/external-storage.ts'
import { gitEnvironment } from './git-environment.ts'

/**
 * The repository files that exist, tracked and untracked, less the ones Git ignores while `useGitignore` holds: the
 * boundary scanner discovery and every scan select from. A symlink to another listed file is the same physical file,
 * so only the file it points to is listed.
 */
export async function repositoryListing(repositoryRoot: string, useGitignore = true): Promise<string[]> {
  const source = scanSource(repositoryRoot)
  const external = source !== repositoryRoot
  const child = Bun.spawn(
    ['git', '-C', source, 'ls-files', '-z', '--cached', '--others', ...(useGitignore ? ['--exclude-standard'] : [])],
    { env: gitEnvironment(external), stdout: 'pipe', stderr: 'pipe' },
  )
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  if (code !== 0) throw new Error(stderr.trim() || `git ls-files exited ${code}`)
  const files = new Set(stdout.split('\0').filter(Boolean))
  const physicalRoot = realpathSync(source)
  return [...files]
    .filter(file => {
      const location = path.join(source, file)
      // A listed temporary file can disappear while Git's output is being read.
      const entry = lstatSync(location, { throwIfNoEntry: false })
      if (!entry) return false
      if (external) return !entry.isSymbolicLink() && inside(physicalRoot, realpathSync(location))
      if (!entry.isSymbolicLink()) return true
      if (!existsSync(location)) return false
      const target = path.relative(physicalRoot, realpathSync(location))
      return !files.has(target.split(path.sep).join('/'))
    })
    .sort()
}
