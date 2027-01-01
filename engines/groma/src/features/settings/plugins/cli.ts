import type { Command } from 'commander'
import { GromaFileSystem } from '../../../infrastructure/groma-filesystem.ts'
import { parseListWindow, printListPage, withListWindowOptions } from '../../../shared/list-window.ts'
import { cloneTheme, enabledThemes } from '../themes/management.ts'
import {
  addPlugin,
  type PluginSelection,
  pluginPresence,
  removePlugin,
  restoreFailure,
  restoreMissingPlugins,
  themeSelection,
  updatePlugin,
} from './management.ts'

/** Runs one command action; a failure prints its message alone and sets the exit code. The scanner commands share it. */
export async function runPluginCommand(action: () => Promise<void>): Promise<void> {
  try {
    await action()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

/** One plugin on one line, its fields separated by tabs; empty fields are left out. */
function pluginLine(fields: string[]): string {
  return fields.filter(Boolean).join('\t')
}

function selectionLine(plugin: PluginSelection): string {
  return pluginLine([plugin.kind, plugin.id, plugin.selection])
}

export function registerPluginCommands(program: Command, cliArgs: readonly string[]): void {
  const plugin = program.command('plugin').description('Manage the plugins config.json lists for this project')

  plugin
    .command('add')
    .description(
      'Add a bundled plugin by id, a theme file, or install and add a scanner from npm, Git, or a local path',
    )
    .argument(
      '<plugin>',
      'bundled theme ( light, dark, blueprint), ./theme.json, package name, package@version, git+https://repository#tag-or-commit, or ./path',
    )
    .action(async (input: string) => {
      await runPluginCommand(async () => {
        const added = await addPlugin(process.cwd(), input)
        console.log('ok')
        console.log(selectionLine(added))
      })
    })

  plugin
    .command('clone')
    .description('Copy a theme into the architecture directory as a file you can edit, and enable the copy')
    .argument('<theme>', 'id of the theme to copy, such as dark')
    .argument('<id>', 'id of the new theme, such as midnight')
    .action(async (theme: string, id: string) => {
      await runPluginCommand(async () => {
        const cloned = await cloneTheme(process.cwd(), theme, id)
        console.log('ok')
        console.log(selectionLine(themeSelection(cloned)))
      })
    })

  plugin
    .command('update')
    .description('Update a plugin to its newest compatible release, or a scanner to an exact source, and record it')
    .argument('<id>', 'configured plugin id')
    .argument('[source]', 'package name, package@version, or git+https://repository#tag-or-commit')
    .action(async (id: string, source?: string) => {
      await runPluginCommand(async () => {
        console.log(selectionLine(await updatePlugin(process.cwd(), id, source)))
      })
    })

  plugin
    .command('install')
    .description('Restore the plugins config.json lists that this computer lacks')
    .action(async () => {
      await runPluginCommand(async () => {
        const { restored, failed } = await restoreMissingPlugins(process.cwd())
        if (failed.length) throw restoreFailure(failed)
        console.log('ok')
        console.log(`${restored.length} restored`)
      })
    })

  withListWindowOptions(
    plugin.command('list').description('List the plugins config.json lists and whether this computer has them'),
  ).action(async options => {
    await runPluginCommand(async () => {
      const root = process.cwd()
      const lines = await GromaFileSystem.open(root).withRead(async () => {
        const plugins = (await pluginPresence(root)).map(item =>
          pluginLine([item.kind, item.id, item.present ? 'found' : 'missing', item.selection, item.message]),
        )
        // Themes have nothing to install, so list them as enabled.
        const themes = (await enabledThemes(root)).map(theme => selectionLine(themeSelection(theme)))
        return [...plugins, ...themes]
      })
      printListPage(lines, parseListWindow(options, cliArgs))
    })
  })

  plugin
    .command('remove')
    .description('Remove a plugin from config.json without deleting the shared cache')
    .argument('<id>', 'plugin id')
    .action(async (id: string) => {
      await runPluginCommand(async () => {
        const removed = await removePlugin(process.cwd(), id)
        console.log('ok')
        console.log(removed)
      })
    })
}
