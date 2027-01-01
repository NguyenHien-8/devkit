import type { WorkSource } from '@devkit/work-source'
import { resolveProjectTree } from './src/features/workspaces/project-discovery.ts'
import { createWebSiteRouter as createRouter } from './src/features/workspaces/web/workspace/server.ts'
import { inWorkspace, projectReads, type WorkspaceRegistry } from './src/features/workspaces/workspace-context.ts'

export async function createWebSiteRouter(
  root: string,
  options: NonNullable<Parameters<typeof createRouter>[1]> & { registry?: WorkspaceRegistry },
) {
  const { registry, ...settings } = options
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
export async function runArchitecture(
  args: string[],
  version: string,
  sourceFor: (root: string) => Promise<WorkSource>,
  registry?: WorkspaceRegistry,
) {
  const cli = await import('./src/app/cli.ts')
  await inWorkspace(registry, () => cli.runArchitecture(args, version, sourceFor))
}
export { initializeArchitectureHub, initializeGroma } from './src/features/setup/cli/initialize.ts'

/** Read the saved model only. Inspection never starts a scanner or follows an unmounted project. */
export async function inspectArchitecture(root: string, registry: WorkspaceRegistry) {
  const { loadSupergraphFromTree } = await import('./src/features/workspaces/supergraph.ts')
  return projectReads.run(
    async path => registry.has(path),
    () =>
      inWorkspace(registry, async () => {
        const graph = await loadSupergraphFromTree(await resolveProjectTree(root))
        return {
          elements: graph.elements.map(({ id, kind, title, parent }) => ({ id, kind, title, parent })),
          relationships: graph.relationships.map(({ source, target, origin, connections }) => ({
            source,
            target,
            origin,
            authored: connections?.some(row => row.authored) === true,
          })),
          flows: graph.flows.map(({ id, title }) => ({ id, title })),
        }
      }),
  )
}
export { currentGitRevision } from './src/features/history/revisions.ts'
export { repositoryListing } from './src/infrastructure/repository-listing.ts'
