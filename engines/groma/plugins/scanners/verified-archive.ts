import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** Verify cached inputs too. Never put unverified download bytes in the build cache. */
export async function verifiedArchive(file: string, url: string, sha256: string, label: string): Promise<string> {
  const cached = existsSync(file)
  let bytes: Uint8Array
  if (cached) bytes = await readFile(file)
  else {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Cannot download ${url}: ${response.status}`)
    bytes = new Uint8Array(await response.arrayBuffer())
  }
  if (createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw new Error(`Unexpected ${label} checksum: ${file}`)
  if (!cached) {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, bytes)
  }
  return file
}
