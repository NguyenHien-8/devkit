import type { WorkSource } from '@devkit/work-source'
import type { ProjectAccess, WorkspaceRegistry } from './src/features/workspaces/workspace-context.ts'
export interface Site {
  open(): Promise<void>
  close(): Promise<void>
  fetch(request: Request): Promise<Response>
}
export function createWebSiteRouter(
  root: string,
  options: ProjectAccess & {
    basePath?: string
    registry?: WorkspaceRegistry
    scan?: boolean
    themeFiles?: readonly string[]
    workSourceFor(root: string): Promise<WorkSource>
  },
): Promise<Site>
export function listProjects(
  root: string,
  registry?: WorkspaceRegistry,
): Promise<{ root: string; key: string; treePath: string }[]>
export function runArchitecture(
  args: string[],
  version: string,
  sourceFor: (root: string) => Promise<WorkSource>,
  registry?: WorkspaceRegistry,
): Promise<void>
export { initializeArchitectureHub, initializeGroma } from './src/features/setup/cli/initialize.ts'
export function inspectArchitecture(
  root: string,
  registry: WorkspaceRegistry,
): Promise<{
  elements: { id: string; kind: string; title: string; parent: string | null }[]
  relationships: { source: string; target: string; origin: string; authored: boolean }[]
  flows: { id: string; title: string }[]
}>
export { currentGitRevision } from './src/features/history/revisions.ts'
export { repositoryListing } from './src/infrastructure/repository-listing.ts'
