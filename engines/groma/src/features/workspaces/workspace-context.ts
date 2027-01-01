import { AsyncLocalStorage } from 'node:async_hooks'
import path from 'node:path'

export type ProjectPermission = (canonicalRoot: string) => Promise<boolean>
export interface ProjectAccess {
  canRead?: ProjectPermission
  canWrite?: ProjectPermission
  canScan?: ProjectPermission
  canManagePlugins?: ProjectPermission
}

// Apply the same read boundary to recursive discovery and linked metadata as to HTTP routes.
export const projectReads = new AsyncLocalStorage<ProjectPermission>()

export interface WorkspaceMember {
  id: string
  path: string
  name?: string
}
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

/** A comparison may read the live tree and both isolated revisions in one call. */
export function inSnapshot<T>(roots: WorkspaceRegistry, run: () => T): T {
  return registries.run(new Map([...(registries.getStore() ?? []), ...roots]), run)
}
