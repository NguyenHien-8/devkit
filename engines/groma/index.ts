import type { WorkSource } from '@devkit/work-source'
import { resolveProjectTree } from './src/features/workspaces/project-discovery.ts'
import { createWebSiteRouter as createRouter } from './src/features/workspaces/web/workspace/server.ts'
import { inWorkspace, type WorkspaceRegistry } from './src/features/workspaces/workspace-context.ts'

export async function createWebSiteRouter(root: string, options: NonNullable<Parameters<typeof createRouter>[1]> & {registry?: WorkspaceRegistry}) {
  const {registry, ...settings} = options
  const site = await inWorkspace(registry, () => createRouter(root, settings))
  return {
    open: () => inWorkspace(registry, () => site.open()),
    close: () => inWorkspace(registry, () => site.close()),
    fetch: (request: Request) => inWorkspace(registry, () => site.fetch(request)),
  }
}
export async function listProjects(root: string, registry?: WorkspaceRegistry) {
  return (await inWorkspace(registry, () => resolveProjectTree(root))).allProjects.filter(project => project.found)
}
export async function runArchitecture(args: string[], version: string, sourceFor: (root: string) => Promise<WorkSource>, registry?: WorkspaceRegistry) {
  const cli = await import('./src/app/cli.ts')
  await inWorkspace(registry, () => cli.runArchitecture(args, version, sourceFor))
}
export { applyTopology } from './src/features/workspaces/workspace-context.ts'
export { initializeGroma, initializeArchitectureHub } from './src/features/setup/cli/initialize.ts'
