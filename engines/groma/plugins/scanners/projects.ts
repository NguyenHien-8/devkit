/** A repository-relative file inside a repository-relative directory; the empty directory is the repository root. */
export function isUnder(file: string, directory: string): boolean {
  return directory === '' || file.startsWith(`${directory}/`)
}

/** Match whole directory segments. A manifest in "." is the fallback even for single-letter subdirectories. */
export function nearestProject(file: string, directories: readonly string[]): string | undefined {
  let nearest: string | undefined
  let longest = -1
  for (const directory of directories) {
    const prefix = directory === '.' ? '' : directory
    if (prefix.length <= longest || !isUnder(file, prefix)) continue
    nearest = directory
    longest = prefix.length
  }
  return nearest
}
