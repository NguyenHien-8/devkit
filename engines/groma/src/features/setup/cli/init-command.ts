import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { externalAggregate, sourceBinding } from '../../../../../../shared/external-storage.ts'
import { gitSucceeded } from '../../../../../../shared/git.ts'
import { type GromaDirectory, NOT_INITIALIZED } from '../../../infrastructure/groma-filesystem.ts'
import { loadArchitecture } from '../../okf/architecture-reader.ts'
import { c4Kind } from '../../okf/okf-profile.ts'
import { type ScannerSetupUi, setupScanners } from '../../scanning/runtime/modules/setup.ts'
import { formatScanSummary, scanRepository } from '../../scanning/scanner.ts'
import { gromaInitialization } from '../../workspaces/project-state.ts'
import { createClackInitUi } from './init-command-ui.ts'
import {
  type GromaInitInput,
  type GromaInitPrompts,
  type GromaInitResult,
  initializeArchitectureHub,
  initializeGroma,
} from './initialize.ts'

export interface InitCommandInput {
  directory?: string
  interactive: boolean
  projectName?: string
  repositoryRoot: string
  /** The caller scans and opens a viewer afterwards, so the wizard skips its scan and viewer questions. */
  opensViewer?: boolean
}

export interface InitCommandUi extends ScannerSetupUi {
  cancel(message: string): void
  confirmInit(): Promise<boolean | undefined>
  confirmOpenWeb(): Promise<boolean | undefined>
  confirmScan(): Promise<boolean | undefined>
  directory(): Promise<GromaDirectory | undefined>
  error(message: string): void
  intro(): Promise<void> | void
  note(message: string, title: string): void
  outro(message: string): void
  projectName(current?: string): Promise<string | undefined>
}

export interface RepositoryInitDependencies {
  gitInitialized(repositoryRoot: string): Promise<boolean>
  initializeGit(repositoryRoot: string): Promise<boolean>
}

export interface InitCommandDependencies extends RepositoryInitDependencies {
  error(message: string): void
  output(message: string): void
  scan(repositoryRoot: string): ReturnType<typeof scanRepository>
  setupScanners: typeof setupScanners
  ui: InitCommandUi
}

export interface InitCommandActions {
  openWeb(): Promise<void>
}

class InitializationCancelled extends Error {}

const clackUi = createClackInitUi()

async function pathExists(filename: string): Promise<boolean> {
  try {
    await stat(filename)
    return true
  } catch {
    return false
  }
}

async function gitInitialized(repositoryRoot: string): Promise<boolean> {
  return (
    (await pathExists(join(repositoryRoot, '.git'))) ||
    gitSucceeded(repositoryRoot, ['rev-parse', '--is-inside-work-tree'])
  )
}

async function initializeGit(repositoryRoot: string): Promise<boolean> {
  return gitSucceeded(repositoryRoot, ['init', '--quiet'])
}

const defaultDependencies: InitCommandDependencies = {
  error: message => console.error(message),
  gitInitialized,
  initializeGit,
  output: message => console.log(message),
  scan: scanRepository,
  setupScanners,
  ui: clackUi,
}

function cancelled(): never {
  throw new InitializationCancelled()
}

function interactivePrompts(ui: InitCommandUi): GromaInitPrompts {
  return {
    projectName: async current => (await ui.projectName(current)) ?? cancelled(),
    directory: async () => (await ui.directory()) ?? cancelled(),
  }
}

async function ensureGit(repositoryRoot: string, dependencies: RepositoryInitDependencies): Promise<void> {
  if (await dependencies.gitInitialized(repositoryRoot)) return
  if (await dependencies.initializeGit(repositoryRoot)) return
  throw new Error('Could not initialize Git. DevKit Architecture setup cannot continue.')
}

/** Shared repository setup used by the terminal wizard and browser setup form. */
export async function initializeRepository(
  repositoryRoot: string,
  input: GromaInitInput,
  overrides: Partial<RepositoryInitDependencies> = {},
  prompts?: GromaInitPrompts,
): Promise<GromaInitResult> {
  const dependencies = { ...defaultDependencies, ...overrides }
  const binding = sourceBinding(repositoryRoot)
  if (binding || externalAggregate(repositoryRoot)) {
    const result = await initializeGroma(repositoryRoot, { ...input, agentInstructions: false }, prompts)
    if (binding) await initializeArchitectureHub(binding.workspace)
    return result
  }
  await ensureGit(repositoryRoot, dependencies)
  return initializeGroma(repositoryRoot, input, prompts)
}

function settingsSummary(projectName: string, directory: GromaDirectory): string {
  return `Project: ${projectName}\nGroma folder: ${directory}/`
}

function commandReminder(ui: InitCommandUi): void {
  ui.note('Run devkit browser for the browser map.', 'Open DevKit Architecture later')
}

function completionMessage(status: 'initialized' | 'unchanged' | 'updated', projectName: string): string {
  if (status === 'unchanged') return 'DevKit Architecture settings unchanged'
  const verb = status === 'updated' ? 'Updated' : 'Initialized'
  return `${verb} DevKit Architecture project: ${projectName}`
}

/** Offer a first scan and the browser map; a caller that opens its own viewer skips both. */
async function offerFirstScan(
  input: InitCommandInput,
  dependencies: InitCommandDependencies,
  actions: InitCommandActions,
  completed: string,
): Promise<void> {
  const ui = dependencies.ui
  if (input.opensViewer) {
    ui.outro(completed)
    return
  }
  const runScan = await ui.confirmScan()
  if (runScan === undefined) cancelled()
  if (!runScan) {
    commandReminder(ui)
    ui.outro(completed)
    return
  }
  const summary = await dependencies.scan(input.repositoryRoot)
  ui.note(formatScanSummary(summary), 'First scan complete')
  const openWeb = await ui.confirmOpenWeb()
  if (openWeb === undefined) cancelled()
  commandReminder(ui)
  ui.outro(completed)
  if (openWeb) await actions.openWeb()
}

async function hasObservedComponents(repositoryRoot: string): Promise<boolean> {
  const records = await loadArchitecture(repositoryRoot)
  return records.documents.some(document => c4Kind(document.frontmatter.type) === 'component')
}

export async function runInitCommand(
  input: InitCommandInput,
  actions: InitCommandActions,
  overrides: Partial<InitCommandDependencies> = {},
): Promise<'cancelled' | 'completed'> {
  const dependencies = { ...defaultDependencies, ...overrides }
  const ui = dependencies.ui
  try {
    if (input.interactive) await ui.intro()
    const result = await initializeRepository(
      input.repositoryRoot,
      { projectName: input.projectName, directory: input.directory },
      overrides,
      input.interactive ? interactivePrompts(ui) : undefined,
    )
    const completed = completionMessage(result.status, result.projectName)
    if (!input.interactive) {
      dependencies.output(completed)
      dependencies.output(`architecture folder: ${result.directory}/`)
      await dependencies.setupScanners(input.repositoryRoot, false, ui, dependencies.output)
      return 'completed'
    }

    ui.note(settingsSummary(result.projectName, result.directory), 'DevKit Architecture settings')
    // Running init again on a finished project keeps its choices: it adds no scanner, and does not scan.
    if (result.status !== 'initialized' && (await hasObservedComponents(input.repositoryRoot))) {
      ui.outro(completed)
      return 'completed'
    }
    if (!(await dependencies.setupScanners(input.repositoryRoot, true, ui, dependencies.output))) cancelled()
    await offerFirstScan(input, dependencies, actions, completed)
    return 'completed'
  } catch (error) {
    if (!(error instanceof InitializationCancelled)) throw error
    if (input.interactive) ui.cancel('Initialization cancelled.')
    return 'cancelled'
  }
}

export type FirstRunOutcome = 'ready' | 'declined' | 'missing' | 'cancelled'

/**
 * The terminal viewer's setup entry. Nothing to do when the project records exist;
 * one sentence and a failure without a TTY; on a TTY, the offer to run the init wizard.
 */
export async function ensureInitialized(
  input: InitCommandInput,
  overrides: Partial<InitCommandDependencies> = {},
): Promise<FirstRunOutcome> {
  if (gromaInitialization(input.repositoryRoot).initialized) return 'ready'
  const dependencies = { ...defaultDependencies, ...overrides }
  if (!input.interactive) {
    dependencies.error(NOT_INITIALIZED)
    return 'missing'
  }
  const wanted = await dependencies.ui.confirmInit()
  if (wanted === undefined) {
    dependencies.ui.cancel('Initialization cancelled.')
    return 'cancelled'
  }
  if (!wanted) {
    dependencies.output('Run devkit architecture init when you are ready.')
    return 'declined'
  }
  const outcome = await runInitCommand(input, { openWeb: async () => undefined }, overrides)
  return outcome === 'completed' ? 'ready' : 'cancelled'
}
