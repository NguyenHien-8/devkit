import path from 'node:path'
import type { WorkSource } from '@devkit/work-source'
import { Command } from 'commander'
import {
  agentGuideNames,
  firstScanAgentNote,
  readAgentGuide,
} from '../features/agent-instructions/agent-instructions.ts'
import { humanInstructionGuide } from '../features/agent-instructions/instructions.ts'
import type { TagFocus } from '../features/authoring/tag-selection.ts'
import { buildArchitectureModel } from '../features/model/architecture-model.ts'
import { awaitsCuration, firstScanHint, firstScanTitle } from '../features/model/empty-world.ts'
import { parseTags } from '../features/model/tags.ts'
import type { ScanSummary, StaleRelationship } from '../features/model/types.ts'
import { loadArchitecture } from '../features/okf/architecture-reader.ts'
import { registerScannerCommands, startBackgroundScannerUpdates } from '../features/scanning/runtime/cli.ts'
import { formatScanReport, previewRepository, scanRepository, watchScan } from '../features/scanning/scanner.ts'
import { registerPluginCommands } from '../features/settings/plugins/cli.ts'
import { ensureInitialized, runInitCommand } from '../features/setup/cli/init-command.ts'
import { registerLintCommand } from '../features/validation/lint-command.ts'
import { crossProjectDrift, reviewRepositoryLinks } from '../features/validation/lint-drift.ts'
import { registerProjectCommands, resolveCommandRoot } from '../features/workspaces/project-cli.ts'
import { superprojectTreeIfConfigured } from '../features/workspaces/supergraph.ts'
import type { SupergraphSliceElements } from '../features/workspaces/supergraph-links.ts'
import { commanderSuggestion } from '../shared/command-suggestion.ts'
import {
  type ListWindow,
  listWindowRequested,
  parseListWindow,
  printListPage,
  withListWindowOptions,
} from '../shared/list-window.ts'
import { stopOnSignal } from './cli-lifecycle.ts'
import { registerWriteCommands } from './write-commands.ts'

export async function runArchitecture(
  cliArgs: string[],
  version: string,
  workSourceFor: (root: string) => Promise<WorkSource>,
) {
  const program = new Command()

  /**
   * Standard input and standard output are both a terminal, as when a person types the command, so prompts can be
   * answered and a browser can open. DevKit, and agents and scripts that run commands without a terminal, redirect at
   * least one of them.
   */
  function interactiveTerminal(): boolean {
    return process.stdin.isTTY === true && process.stdout.isTTY === true
  }

  function selectedInOption(): string | undefined {
    return program.opts().in
  }

  async function openTerminalMap(root: string): Promise<void> {
    const { startTerminalViewer } = await import('./view-host.ts')
    const viewer = await startTerminalViewer(root, { workSourceFor })
    await viewer.closed
  }

  async function continueWhenReady(repositoryRoot: string, interactive: boolean): Promise<boolean> {
    const door = await ensureInitialized({
      repositoryRoot,
      interactive,
      opensViewer: true,
    })
    if (door !== 'ready' && door !== 'declined') process.exitCode = 1
    return door === 'ready'
  }

  async function openTerminalView(
    target: string | undefined,
    plain: boolean,
    window: ListWindow,
    changed?: true | string[],
  ): Promise<void> {
    const root = await resolveCommandRoot(process.cwd(), selectedInOption())
    if (changed !== undefined) {
      const commits = changed === true ? [] : changed
      if (target || commits.length > 2)
        throw new Error('Use devkit architecture view --changed with zero, one or two commits.')
      const { renderPlainChanges } = await import('../features/visualization/cli/plain-world.ts')
      console.log(await renderPlainChanges(root, window, commits[0], commits[1]))
      return
    }
    if (!(await continueWhenReady(root, target === undefined && !plain))) return
    if (target) {
      const { renderPlainRecord } = await import('../features/visualization/cli/plain-world.ts')
      const result = await renderPlainRecord(root, target, plain, window)
      if (!result.ok) {
        console.error(result.message)
        process.exitCode = 1
        return
      }
      process.stdout.write(result.text)
    } else if (plain) {
      const { renderPlainWorld } = await import('../features/visualization/cli/plain-world.ts')
      console.log(await renderPlainWorld(root, window))
    } else {
      await openTerminalMap(root)
    }
  }

  async function initializeProject(projectName: string | undefined, directory: string | undefined): Promise<void> {
    try {
      const outcome = await runInitCommand(
        {
          repositoryRoot: process.cwd(),
          projectName,
          directory,
          interactive: interactiveTerminal(),
          opensViewer: true,
        },
        {
          openWeb: async () => {
            console.log('Open Architecture with devkit browser.')
          },
        },
      )
      if (outcome === 'cancelled') process.exitCode = 1
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    }
  }

  interface ExportCommandOptions {
    url?: string
    revision?: string[]
    from?: string[]
    /** Comma-separated tags, as typed. */
    includeFilter?: string
    excludeFilter?: string
  }

  function collectRepeatableOption(value: string, previous: string[] = []): string[] {
    return [...previous, value]
  }

  async function exportWeb(directory: string, options: ExportCommandOptions): Promise<void> {
    const root = await resolveCommandRoot(process.cwd(), selectedInOption())
    const { exportWebViewer } = await import('../features/export/web/export.ts')
    const filter: TagFocus = {
      focused: parseTags(options.includeFilter ?? ''),
      match: 'any',
      excluded: parseTags(options.excludeFilter ?? ''),
    }
    const filtered = filter.focused.length > 0 || filter.excluded.length > 0
    const exported = await exportWebViewer(root, directory, {
      url: options.url,
      revision: options.revision,
      from: options.from,
      ...(filtered ? { filter } : {}),
    })
    console.log(`devkit architecture export at ${path.resolve(directory)}`)
    await exported.close()
  }

  /** A stored architecture nobody has curated yet; false where Groma is not set up or cannot read it. */
  async function awaitingCuration(root: string): Promise<boolean> {
    try {
      return awaitsCuration(buildArchitectureModel((await loadArchitecture(root)).documents))
    } catch {
      return false
    }
  }

  function reportStaleLinks(links: readonly StaleRelationship[]): void {
    if (links.length === 0) return
    console.log(
      `${links.length} unresolved ${links.length === 1 ? 'relationship' : 'relationships'}. Open Project review in the map or run devkit architecture lint.`,
    )
    for (const { source, target } of links.slice(0, 5)) console.log(`  ${source} -> ${target}`)
  }

  async function reportScan(root: string, summary: ScanSummary, label?: string): Promise<SupergraphSliceElements> {
    const { documents } = await loadArchitecture(root)
    const model = buildArchitectureModel(documents)
    console.log(label === undefined ? 'ok' : `[${label}] ok`)
    console.log(formatScanReport(root, summary))
    reportStaleLinks(reviewRepositoryLinks(root, documents, model.elements).stale)
    if (awaitsCuration(model)) console.log(`${firstScanTitle}. ${firstScanHint}`)
    return { root, key: label ?? 'root', rawElements: model.elements }
  }

  async function scanProject(root: string, preview: boolean, label?: string): Promise<SupergraphSliceElements> {
    if (preview) {
      const { preview: changes, summary } = await previewRepository(root)
      console.log(`[${label ?? 'root'}] preview (no changes written)`)
      for (const kind of ['added', 'updated', 'removed', 'unassigned', 'conflicts'] as const) {
        for (const file of changes[kind]) console.log(`${kind}: ${file}`)
      }
      return reportScan(root, summary, label)
    }
    const slice = await reportScan(root, await scanRepository(root), label)
    try {
      await startBackgroundScannerUpdates(root)
    } catch (error) {
      console.warn(`Could not start automatic scanner updates for ${root}`, error)
    }
    return slice
  }

  async function scanOnce(preview: boolean): Promise<void> {
    const root = await resolveCommandRoot(process.cwd(), selectedInOption())
    const superTree = await superprojectTreeIfConfigured(root)
    if (superTree !== undefined) {
      const slices: SupergraphSliceElements[] = []
      if (superTree.hasBundle) slices.push(await scanProject(root, preview, 'root'))
      for (const project of superTree.architectureProjects) {
        slices.push(await scanProject(project.root, preview, project.key))
      }
      const links = await crossProjectDrift(root, slices)
      if (links.length) console.log('[superproject]')
      reportStaleLinks(links)
      return
    }
    await scanProject(root, preview)
  }

  async function runScan(watchEnabled: boolean, preview: boolean): Promise<void> {
    if (!watchEnabled) return scanOnce(preview)
    if (preview) throw new Error('--preview cannot be combined with --watch')
    const root = await resolveCommandRoot(process.cwd(), selectedInOption())
    const session = await watchScan(root, {
      onFold: async summary => {
        await reportScan(root, summary)
      },
      onError: error => {
        console.error(error instanceof Error ? error.message : String(error))
      },
    })
    stopOnSignal(() => session.close())
  }

  function rejectUnknownCommand(word: string): never {
    const listed = program
      .createHelp()
      .visibleCommands(program)
      .map(command => command.name())
    return program.error(`error: unknown command '${word}'${commanderSuggestion(word, listed)}`)
  }

  program
    .name('devkit architecture')

    .description("This repo's architecture in Git")
    .option('--plain', 'print as plain text')
    .option('--in <project>', 'target a mounted child repository by key or path')
    .hook('preAction', (_, command) => {
      if (command === program && program.args.length > 0) rejectUnknownCommand(program.args[0])
    })

    .action(() => {
      program.outputHelp()
    })

  program
    .command('init')
    .description('Initialize this repository for DevKit Architecture')
    .argument('[project-name]', 'project name')
    .option('--directory <directory>', 'groma, .groma or docs/architecture/groma')
    .action(async (projectName: string | undefined, options) => {
      await initializeProject(projectName, options.directory)
    })

  program
    .command('export')
    .description('Export the browser map as a read-only static site')
    .argument('<directory>', 'output directory')
    .option('--url <url>', 'public URL of the exported directory, for social previews')
    .option(
      '--revision <commit>',
      'export this commit or <project>=<commit> tuple instead of the working tree',
      collectRepeatableOption,
    )
    .option(
      '--from <commit>',
      'compare this starting commit or <project>=<commit> tuple with --revision',
      collectRepeatableOption,
    )
    .option(
      '--include-filter <tags>',
      'export the elements these comma-separated tags light, including group members, flow step ends and their parents',
    )
    .option(
      '--exclude-filter <tags>',
      'omit elements matching these comma-separated tags and groups or flows that carry them',
    )
    .action(async (directory: string, options: ExportCommandOptions) => {
      try {
        await exportWeb(directory, options)
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exitCode = 1
      }
    })

  withListWindowOptions(
    program
      .command('find')
      .description('Find elements and flows whose stored text contains every word')
      .argument('<words...>', 'literal words, ignoring case')
      .option('--plain', 'print one line per match'),
  ).action(async (words: string[], options) => {
    const window = parseListWindow(options, cliArgs)
    const root = await resolveCommandRoot(process.cwd(), selectedInOption())
    if (!(await continueWhenReady(root, false))) return
    const { loadAnnotatedArchitecture } = await import('./core.ts')
    const { findRecords } = await import('../features/search/search.ts')
    const hits = findRecords(await loadAnnotatedArchitecture(root), words)
    printListPage(hits, window)
    if (hits.length === 0) {
      console.error('No stored text matches. The map may be incomplete. Search the source files too.')
      process.exitCode = 1
    }
  })

  withListWindowOptions(
    program
      .command('view')
      .option(
        '--changed [commits...]',
        'compare HEAD or one commit to the working tree, or compare two commits in order',
      )
      .description('Open the terminal map or inspect saved architecture')
      .argument('[target]', 'element, group, flow or draft ID, or an exact source path for its owner and connections')
      .option(
        '--plain',
        'show the map overview, parts and connections, or numbered flow steps (default outside interactive terminals)',
      )
      .option(
        '--markdown',
        'print the complete Markdown record for an ID (default with an ID in an interactive terminal)',
      ),
  ).action(async (target: string | undefined, options) => {
    try {
      const forcePlain = Boolean(program.opts().plain || options.plain)
      if (options.markdown && options.changed) throw new Error('--markdown cannot be combined with --changed.')
      if (options.markdown && forcePlain) throw new Error('--markdown cannot be combined with --plain.')
      if (options.markdown && !target) throw new Error('--markdown requires a record ID.')
      const plain =
        forcePlain ||
        (!options.markdown && !interactiveTerminal()) ||
        (target === undefined && listWindowRequested(options))
      await openTerminalView(target, plain, parseListWindow(options, cliArgs), options.changed)
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    }
  })

  program
    .command('scan')
    .description('Update the architecture and report unresolved file links')
    .addHelpText(
      'after',
      'Review missing or unowned files in Project review or run devkit architecture lint for repair commands.',
    )
    .option('--preview', 'review proposed changes without writing architecture records')
    .option('--watch', 'scan again when supported source changes')
    .action(async options => {
      try {
        await runScan(options.watch === true, options.preview === true)
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exitCode = 1
      }
    })

  registerScannerCommands(program, cliArgs)
  registerPluginCommands(program, cliArgs)
  registerProjectCommands(program)
  registerLintCommand(program, cliArgs)
  registerWriteCommands(program)

  program
    .command('instructions')
    .description('Open or print a shipped human guide')
    .argument('[guide]', 'overview or authoring')
    .action(async (guide: string | undefined) => {
      const selected = humanInstructionGuide(guide)
      if (selected === undefined) {
        console.error(`unknown guide: ${guide}`)
        process.exitCode = 1
        return
      }
      console.log(selected.content)
    })

  program
    .command('agent-instructions')
    .description('Print the agent guide index or a guide such as devkit')
    .argument('[guide]', agentGuideNames.join(', '))
    .action(async (guide: string | undefined) => {
      const selected = await readAgentGuide(guide)
      if (selected === undefined) {
        console.error(`unknown agent guide: ${guide}`)
        process.exitCode = 1
        return
      }
      if (guide === undefined) {
        try {
          const root = await resolveCommandRoot(process.cwd(), selectedInOption())
          if (await awaitingCuration(root)) console.log(`${firstScanAgentNote}\n`)
        } catch (error) {
          console.error(error instanceof Error ? error.message : String(error))
          process.exitCode = 1
          return
        }
      }
      console.log(selected)
    })

  // The root receives a mistyped command as a word and its preAction hook reports it. Commander copies this setting
  // into commands created after it, so it is set only as parsing starts: subcommands keep rejecting extra words.
  program.version(version)
  await program.allowExcessArguments().parseAsync(cliArgs, { from: 'user' })
}
