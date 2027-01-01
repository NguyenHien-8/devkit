import { realpath } from 'node:fs/promises'
import { createScannerSession, type ScannerSession } from './session.ts'

type Observer = NonNullable<Parameters<typeof createScannerSession>[1]>
type Entry = { initialScan?: Promise<void>; listeners: Set<Observer>; opening: Promise<ScannerSession> }

/** Each web router owns one subscription per checkout across combined and leaf maps. */
export class ScannerPool {
  private entries = new Map<string, Entry>()

  async acquire(root: string, observer: Observer) {
    const key = await realpath(root)
    let entry = this.entries.get(key)
    if (!entry) {
      const listeners = new Set<Observer>()
      const opening = createScannerSession(key, {
        scan: observer.scan,
        canScan: observer.canScan,
        canManagePlugins: observer.canManagePlugins,
        watchesFile: file => [...listeners].some(item => item.watchesFile?.(file)),
        onSettings: state => {
          for (const item of listeners) item.onSettings?.(state)
        },
        onProgress: progress => {
          for (const item of listeners) item.onProgress?.(progress)
        },
        onError: error => {
          for (const item of listeners) item.onError?.(error)
        },
        onPluginsChanged: async () => {
          await Promise.all([...listeners].map(item => item.onPluginsChanged?.()))
        },
        onFold: async summary => {
          await Promise.all([...listeners].map(item => item.onFold?.(summary)))
        },
      })
      entry = { listeners, opening, initialScan: observer.scan ? Promise.resolve() : undefined }
      this.entries.set(key, entry)
    }
    const current = entry
    current.listeners.add(observer)
    const release = async () => {
      if (!current.listeners.delete(observer) || current.listeners.size) return
      this.entries.delete(key)
      const session = await current.opening.catch(() => undefined)
      await session?.close()
    }
    try {
      const session = await current.opening
      await session.ready
      // The combined workspace subscribes without scanning. Promote its session once on first leaf open.
      if (observer.scan) {
        current.initialScan ??= session.scanOnOpen().catch(error => {
          current.initialScan = undefined
          throw error
        })
        await current.initialScan
      }
      return {
        get state() {
          return session.state
        },
        scanState: session.scanState,
        review: session.review,
        change: session.change,
        refresh: session.refresh,
        reconfigure: session.reconfigure,
        close: release,
      }
    } catch (error) {
      await release()
      throw error
    }
  }
}
