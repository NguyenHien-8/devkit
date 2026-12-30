import { AsyncLocalStorage } from 'node:async_hooks'
import path from 'node:path'
import { readGromaConfig } from '../../infrastructure/config.ts'
import { GromaFileSystem } from '../../infrastructure/groma-filesystem.ts'

export type ProjectPermission = (canonicalRoot: string) => Promise<boolean>
export interface ProjectAccess {
  canRead?: ProjectPermission
  canWrite?: ProjectPermission
  canScan?: ProjectPermission
  canManagePlugins?: ProjectPermission
}

// Apply the same read boundary to recursive discovery and linked metadata as to HTTP routes.
export const projectReads = new AsyncLocalStorage<ProjectPermission>()

export interface WorkspaceMember { id: string; path: string; name?: string }
export type WorkspaceRegistry = ReadonlyMap<string, readonly WorkspaceMember[]>

// Bind one immutable registry snapshot to each CLI invocation or server session.
// Independent embedded servers must never share a process-wide project list.
const registries = new AsyncLocalStorage<WorkspaceRegistry>()
export function inWorkspace<T>(registry: WorkspaceRegistry | undefined, run: () => T): T {
  return registry ? registries.run(registry, run) : run()
}
export function workspaceChildren(root: string) {
  return registries.getStore()?.get(path.resolve(root))
}

// Legacy architecture topology may group siblings, but cannot add a checkout
// outside the registry. Unlisted members keep their workspace parent.
export async function applyTopology(registry: WorkspaceRegistry): Promise<WorkspaceRegistry> {
  const result = new Map(registry)
  for (const [parent, siblings] of registry) {
    if (siblings.length < 2 || !GromaFileSystem.find(parent)?.exists('config.json')) continue
    const declared = (await readGromaConfig(parent)).projects
    if (!declared?.length) continue
    const pending = new Map(siblings.map(member => [path.resolve(member.path), member]))
    async function group(folder: string, links: string[]): Promise<WorkspaceMember[]> {
      const children: WorkspaceMember[] = []
      for (const link of links) {
        const child = path.resolve(folder, link)
        const member = pending.get(child)
        if (!member) continue
        pending.delete(child)
        children.push(member)
        if (registry.get(child)?.length || !GromaFileSystem.find(child)?.exists('config.json')) continue
        const nested = (await readGromaConfig(child)).projects
        if (nested?.length) result.set(child, await group(child, nested))
      }
      return children
    }
    const children = [...await group(parent, declared), ...pending.values()]
    result.set(parent, children)
  }
  return result
}
