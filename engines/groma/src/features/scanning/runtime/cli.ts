import type { Command } from 'commander'
import { readGromaConfig } from '../../../infrastructure/config.ts'
import {
  type ListWindowInput,
  parseListWindow,
  printListPage,
  withListWindowOptions,
} from '../../../shared/list-window.ts'
import { runPluginCommand } from '../../settings/plugins/cli.ts'
import { createClackInitUi } from '../../setup/cli/init-command-ui.ts'
import { scanRepository } from '../scanner.ts'
import { discoverScanners, discoveryItems, discoveryNote } from './modules/discovery.ts'
import { updateNpmScanners } from './modules/inventory.ts'
import { parseScannerSource } from './modules/package.ts'
import { checkScannerReadiness, formatReadiness, requireScannerReadiness } from './modules/readiness.ts'
import { setupScanners } from './modules/setup.ts'

/** A one-shot scan must not wait for the registry. Watch sessions own their update checks. */
export async function startBackgroundScannerUpdates(root: string): Promise<void> {
  const config = await readGromaConfig(root)
  if (config.automaticUpdates !== true) return
  if (!config.scanners.some(scanner => parseScannerSource(root, scanner.source).kind === 'npm')) return
  const entry = Bun.isStandaloneExecutable ? [] : [Bun.main]
  const child = Bun.spawn([process.execPath, ...entry, 'architecture', 'scanner', 'refresh'], {
    cwd: root,
    env: { ...process.env, DEVKIT_CWD: root },
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'ignore',
    detached: true,
  })
  child.unref()
}

export function registerScannerCommands(program: Command, cliArgs: readonly string[]): void {
  const scanner = program
    .command('scanner')
    .description(
      'Set up and check the scanners of this project; devkit architecture plugin adds, updates and removes them',
    )

  // Internal job for a one-shot scan; ordinary architecture watching publishes its scan result.
  scanner.command('refresh', { hidden: true }).action(async () => {
    if (await updateNpmScanners(process.cwd())) await scanRepository(process.cwd())
  })

  scanner
    .command('settings')
    .description('Open the plugins screen of this project')
    .action(() =>
      runPluginCommand(async () => {
        if (process.stdin.isTTY && process.stdout.isTTY)
          await (await import('../../settings/tui/plugin-settings.ts')).startPluginSettings(process.cwd())
        else
          console.log(
            JSON.stringify(
              await (await import('../../settings/plugins/settings.ts')).readPluginSettings(process.cwd()),
              null,
              2,
            ),
          )
      }),
    )

  scanner
    .command('setup')
    .description('Review project scanners, select additions, and check project readiness')
    .option('--no-interactive', 'Report recommendations and readiness without installing')
    .action(async (options: { interactive: boolean }) => {
      await runPluginCommand(async () => {
        const interactive = options.interactive && Boolean(process.stdin.isTTY && process.stdout.isTTY)
        const completed = await setupScanners(process.cwd(), interactive, createClackInitUi(), console.log)
        if (!completed) process.exitCode = 1
      })
    })

  scanner
    .command('check')
    .description('Check enabled scanner packages and project tooling without installing')
    .action(async () => {
      await runPluginCommand(async () => {
        const readiness = await checkScannerReadiness(process.cwd())
        console.log(formatReadiness(readiness))
        requireScannerReadiness(readiness)
      })
    })

  withListWindowOptions(
    scanner
      .command('discover')
      .description('Find project declarations and recommend official scanners')
      .option('--json', 'Print the discovery result as JSON'),
  ).action(async (options: ListWindowInput & { json?: boolean }) => {
    await runPluginCommand(async () => {
      const window = parseListWindow(options, cliArgs)
      const result = await discoverScanners(process.cwd())
      if (options.json) {
        console.log(JSON.stringify(result, null, 2))
        return
      }
      printListPage(discoveryItems(result), window, [discoveryNote])
    })
  })
}
