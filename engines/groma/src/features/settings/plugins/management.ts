import { readGromaConfig, updateGromaConfig } from '../../../infrastructure/config.ts'
import {
  addScanner,
  configuredScannerModules,
  removeScanner,
  restoreScanner,
  type ScannerInstallOptions,
  updateScanner,
} from '../../scanning/runtime/modules/inventory.ts'
import { themeEntries } from '../themes/configured.ts'
import { disableTheme, enableTheme, themeEntry } from '../themes/management.ts'

/** Only scanners need installation. DevKit supplies tasks directly and themes ship as assets. */

export type PluginKind = 'scanner' | 'workSource'

/** One listed plugin as this computer has it. */
export interface PluginPresence {
  kind: PluginKind
  id: string
  /** The scanner id, or the work source's name such as DevKit. */
  name: string
  /** The scanner source last selected, or the lowest tool version of a work source. */
  selection: string
  present: boolean
  /** Why the plugin is not present; empty when it is. */
  message: string
}

/** Every plugin config.json lists, scanners first, with whether this computer has it. */
export async function pluginPresence(root: string, options: ScannerInstallOptions = {}): Promise<PluginPresence[]> {
  const scanners = (await configuredScannerModules(root, options)).map(module => ({
    kind: 'scanner' as const,
    id: module.id,
    name: module.id,
    selection: module.source,
    present: module.status === 'found',
    message: module.status === 'missing' ? `Package missing: ${module.source}` : '',
  }))
  return scanners
}

/** A plugin or a theme as a command reports it after adding or updating it. */
export interface PluginSelection {
  kind: PluginKind | 'theme'
  id: string
  selection: string
}

/** A theme entry as a command reports it: its file, or `bundled`. */
export function themeSelection(theme: { id: string; source?: string }): PluginSelection {
  return { kind: 'theme', id: theme.id, selection: theme.source ?? 'bundled' }
}

export async function addPlugin(
  root: string,
  input: string,
  options: ScannerInstallOptions = {},
): Promise<PluginSelection> {
  const id = input.trim()
  const theme = themeEntry(id)
  if (theme !== undefined) return themeSelection(await enableTheme(root, theme))
  const added = await addScanner(root, input, options)
  return { kind: 'scanner', id: added.id, selection: added.source }
}

/** Removes a plugin from config.json. Ids are unique across sections, so the id finds the one entry. */
export async function removePlugin(root: string, id: string): Promise<string> {
  const config = await readGromaConfig(root)
  if (config.scanners.some(scanner => scanner.id === id)) return removeScanner(root, id)
  if (themeEntries(config).some(theme => theme.id === id)) {
    await disableTheme(root, id)
    return id
  }
  if (!config.workSources.some(work => work.id === id)) throw new Error(`plugin is not configured: ${id}`)
  await updateGromaConfig(root, current => {
    if (!current.workSources.some(work => work.id === id)) throw new Error(`plugin is not configured: ${id}`)
    return { ...current, workSources: current.workSources.filter(work => work.id !== id) }
  })
  return id
}

/**
 * Moves a plugin to another release and records the selected source.
 * A scanner moves to its newest compatible release or the exact source given.
 */
export async function updatePlugin(
  root: string,
  id: string,
  input?: string,
  options: ScannerInstallOptions = {},
): Promise<PluginSelection> {
  const config = await readGromaConfig(root)
  if (config.scanners.some(scanner => scanner.id === id)) {
    const updated = await updateScanner(root, id, input, options)
    return { kind: 'scanner', id, selection: updated.source }
  }
  if (themeEntries(config).some(theme => theme.id === id))
    throw new Error(`${id} is a theme and has no releases; edit its theme file instead`)
  throw new Error(`Only configured scanners can be updated: ${id}`)
}

/** Restores one listed plugin; preserve the configured version. */
export async function restorePlugin(root: string, id: string, options: ScannerInstallOptions = {}): Promise<void> {
  const config = await readGromaConfig(root)
  if (config.scanners.some(scanner => scanner.id === id)) return restoreScanner(root, id, options)
  if (!config.workSources.some(work => work.id === id)) throw new Error(`plugin is not configured: ${id}`)
  // Task data is always supplied directly by DevKit.
}

export type RestoreState = 'restoring' | 'restored' | 'failed'

/**
 * Restores every plugin this computer lacks, one at a time and past failures. `onChange` hears each plugin start
 * and end, with the reason when it failed; the result lists the plugins that could not be restored.
 */
export async function restoreMissingPlugins(
  root: string,
  onChange: (id: string, state: RestoreState, message: string) => void = () => {},
  options: ScannerInstallOptions = {},
): Promise<{ restored: string[]; failed: { id: string; message: string }[] }> {
  const result: Awaited<ReturnType<typeof restoreMissingPlugins>> = { restored: [], failed: [] }
  for (const plugin of await pluginPresence(root, options)) {
    if (plugin.present) continue
    onChange(plugin.id, 'restoring', '')
    try {
      await restorePlugin(root, plugin.id, options)
      result.restored.push(plugin.id)
      onChange(plugin.id, 'restored', '')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      result.failed.push({ id: plugin.id, message })
      onChange(plugin.id, 'failed', message)
    }
  }
  return result
}

/** The failures of a restore as one error, one line per plugin. */
export function restoreFailure(failed: readonly { id: string; message: string }[]): Error {
  return new Error(failed.map(({ id, message }) => `${id}: ${message}`).join('\n'))
}
