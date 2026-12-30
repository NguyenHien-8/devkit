import path from 'node:path'

export function toPosixRelative(fromRoot: string, targetPath: string): string {
  return path.relative(fromRoot, targetPath).split(path.sep).join('/')
}
