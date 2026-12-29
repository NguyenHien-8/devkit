export const gromaDirectories = ['groma', '.groma', 'docs/architecture/groma'] as const

/** Match complete path segments, including the project prefix on combined maps. */
export function architectureRootOf(filename: string): string {
  const root = gromaDirectories.find(dir => filename.startsWith(dir + '/'))
  if (root) return root
  // Qualified files on combined maps have a project key before the bundle.
  for (const dir of gromaDirectories) {
    const index = filename.indexOf('/' + dir + '/')
    if (index >= 0) return filename.slice(0, index + 1 + dir.length)
  }
  throw new Error(`Unknown architecture location: ${filename}`)
}

export function relativeToGromaRoot(filename: string): string {
  return filename.slice(architectureRootOf(filename).length + 1)
}

export function singleDirectory(found: readonly (typeof gromaDirectories[number])[]) {
  if (found.length > 1) {
    throw new Error(`Both ${found.map(dir => dir + '/').join(' and ')} exist; keep one architecture directory`)
  }
  return found[0]
}
