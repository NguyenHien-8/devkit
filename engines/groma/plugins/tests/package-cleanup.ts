import { rm } from 'node:fs/promises'

// A worker can exit before Windows releases its executable. Bun's recursive
// rm can still report a sharing violation with maxRetries set.
export async function removeOnceUnlocked(folder: string): Promise<void> {
  const deadline = performance.now() + 5000
  while (true) {
    try {
      return await rm(folder, { recursive: true, force: true })
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? error.code : undefined
      const remaining = deadline - performance.now()
      if (process.platform !== 'win32' || remaining <= 0) throw error
      if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES' && code !== 'ENOTEMPTY') throw error
      await Bun.sleep(Math.min(100, remaining))
    }
  }
}
