import { type GromaDirectory, GromaFileSystem } from '../../infrastructure/groma-filesystem.ts'
import { workspaceChildren } from './workspace-context.ts'

export function hasArchitectureBundle(filesystem: GromaFileSystem | undefined): boolean {
  return filesystem?.exists('index.md') === true && filesystem.exists('project.md')
}

export function gromaInitialization(repositoryRoot: string): { directory?: GromaDirectory; initialized: boolean } {
  const filesystem = GromaFileSystem.find(repositoryRoot)
  const children = workspaceChildren(repositoryRoot)
  return {
    directory: filesystem?.directory,
    initialized: hasArchitectureBundle(filesystem) || !!children?.length,
  }
}
