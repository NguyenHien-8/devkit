import type { WorkspaceRegistry } from './src/features/workspaces/workspace-context.ts'
import type { WorkSource } from '@devkit/work-source'
export interface Site {
  open(): Promise<void>
  close(): Promise<void>
  fetch(request: Request): Promise<Response>
}
export function createWebSiteRouter(root: string, options: {
  basePath?: string
  registry?: WorkspaceRegistry
  scan: boolean
  canScan?: (root: string) => Promise<boolean>
  themeFiles?: readonly string[]
  workSourceFor(root: string): Promise<WorkSource>
}): Promise<Site>
export function listProjects(root: string, registry?: WorkspaceRegistry): Promise<{ root: string; key: string; treePath: string }[]>
export function runArchitecture(args: string[], version: string, sourceFor: (root: string) => Promise<WorkSource>, registry?: WorkspaceRegistry): Promise<void>
export function applyTopology(registry: WorkspaceRegistry): Promise<WorkspaceRegistry>
export { initializeGroma, initializeArchitectureHub } from './src/features/setup/cli/initialize.ts'
