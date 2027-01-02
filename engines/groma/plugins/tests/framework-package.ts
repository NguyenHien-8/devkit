import { afterAll } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ScannerPlugin } from '@groma/scanner'

// Each distinct import path retains another compiled TypeScript WASM module.
// Share only the immutable package within a suite. Each scan still creates its own reactor.
export function frameworkPackage(build: (destination: string) => Promise<void>) {
  let artifact: string | undefined
  async function load() {
    artifact = await mkdtemp(path.join(os.tmpdir(), 'groma-framework-'))
    await build(artifact)
    const scanner: ScannerPlugin = (await import(path.join(artifact, 'dist/index.js'))).default
    return { artifact, scanner }
  }

  afterAll(async () => {
    if (artifact) await rm(artifact, { recursive: true, force: true })
  })
  let pending: ReturnType<typeof load> | undefined
  return () => (pending ??= load())
}
