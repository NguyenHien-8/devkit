import { readFileSync } from 'node:fs'
import path from 'node:path'

// Only package assembly needs the tracked notices. The installed package is self-contained.
export function scannerNotice(root: string, file = 'THIRD-PARTY-NOTICES.txt'): string {
  const source = path.resolve(root, '../../../../../.github/license/scanners', path.basename(root), file)
  if (!readFileSync(source, 'utf8').trim()) throw new Error(`Empty scanner notice: ${source}`)
  return source
}
