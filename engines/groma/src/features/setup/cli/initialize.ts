import { initializeAgentInstructions } from '../../agent-instructions/agent-instructions.ts'
import { mkdir } from 'node:fs/promises'
import { recordDefaultWebHost, writeGromaConfig } from '../../../infrastructure/config.ts'
import {
  GromaFileSystem,
  type GromaDirectory,
} from '../../../infrastructure/groma-filesystem.ts'
import {
  type ProjectProfile,
  parseProjectProfile,
  renderProjectProfile,
  saveProjectProfile,
} from '../../workspaces/project-profile.ts'

export interface GromaInitInput {
  projectName?: string
  directory?: string
  agentInstructions?: boolean
}

export interface GromaInitPrompts {
  projectName(current?: string): Promise<string>
  directory(): Promise<string>
}

export interface GromaInitResult {
  directory: GromaDirectory
  projectName: string
  status: 'initialized' | 'unchanged' | 'updated'
}

async function existingProjectProfile(
  filesystem: GromaFileSystem | undefined,
): Promise<ProjectProfile | undefined> {
  if (filesystem === undefined || !filesystem.exists('project.md')) return undefined
  const sourceFilename = filesystem.sourceFilename('project.md')
  return parseProjectProfile(
    await filesystem.read('project.md'),
    sourceFilename,
  )
}

async function requiredProjectName(
  supplied: string | undefined,
  current: string | undefined,
  prompts: GromaInitPrompts | undefined,
): Promise<string> {
  const selected = supplied ?? (prompts === undefined
    ? current
    : await prompts.projectName(current))
  const projectName = selected?.trim()
  if (!projectName) {
    throw new Error('project name is required when DevKit Architecture is not initialized')
  }
  return projectName
}

async function requiredDirectory(
  supplied: string | undefined,
  prompts: GromaInitPrompts | undefined,
): Promise<string> {
  const directory = (supplied ?? await prompts?.directory())?.trim()
  if (!directory) {
    throw new Error('--directory is required when DevKit Architecture is not initialized')
  }
  return directory
}

export async function initializeGroma(
  repositoryRoot: string,
  input: GromaInitInput = {},
  prompts?: GromaInitPrompts,
): Promise<GromaInitResult> {
  const existing = GromaFileSystem.find(repositoryRoot)
  if (existing !== undefined && input.directory !== undefined) {
    GromaFileSystem.initialize(repositoryRoot, input.directory)
  }
  const storedProfile = await existingProjectProfile(existing)
  const projectName = await requiredProjectName(
    input.projectName,
    storedProfile?.title,
    prompts,
  )
  const requestedDirectory = existing?.directory
    ?? await requiredDirectory(input.directory, prompts)
  const filesystem = GromaFileSystem.initialize(
    repositoryRoot,
    existing === undefined ? requestedDirectory : input.directory,
  )

  const status = await filesystem.withAccess(async () => {
    const current = await existingProjectProfile(filesystem)
    const renamed = current !== undefined && current.title !== projectName
    if (current === undefined) {
      await filesystem.write('project.md', await renderProjectProfile({ title: projectName, overview: `Architecture for ${projectName}.` }))
      await recordDefaultWebHost(repositoryRoot)
    } else if (renamed) {
      await saveProjectProfile(repositoryRoot, { ...current, title: projectName })
    }
    await filesystem.refreshIndex()
    const upgraded = await filesystem.upgradeOkfVersion()
    if (current === undefined) return 'initialized'
    return renamed || upgraded ? 'updated' : 'unchanged'
  })
  if (input.agentInstructions !== false) await initializeAgentInstructions(repositoryRoot)

  return {
    directory: filesystem.directory,
    projectName,
    status,
  }
}

/** A workspace hub owns cross-project relationships and flows. Membership comes from DevKit. */
export async function initializeArchitectureHub(root: string): Promise<void> {
  const hub = GromaFileSystem.find(root) ?? GromaFileSystem.initialize(root, 'groma')
  if (hub.exists('config.json') || hub.exists('scanners.json')) return
  await mkdir(hub.absolute(), { recursive: true })
  await writeGromaConfig(root, { scanners: [], workSources: [] })
}
