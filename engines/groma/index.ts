import type { WorkSource } from '@groma/work-source'
import { resolveProjectTree } from './src/project-discovery.ts'
export { createWebSiteRouter } from './src/viewers/web/workspace/server.ts'
export async function listProjects(root: string) {
  return (await resolveProjectTree(root)).allProjects.filter(project => project.found)
}
export async function runArchitecture(args: string[], version: string, sourceFor: (root: string) => Promise<WorkSource>) {
  const cli = await import('./src/cli.ts')
  await cli.runArchitecture(args, version, sourceFor)
}
