import type { ScannerSettings } from '@groma/scanner'
import { optionalPositiveInteger } from '../../worker-process.ts'

export interface CSharpConfig {
  input?: string
  configuration: string
  maxProjects: number
  maxFiles: number
  timeoutSeconds?: number
}

const defaults = { configuration: 'Debug', maxProjects: 128, maxFiles: 20_000 }
const configName = 'csharp scanner settings'

function optionalText(value: unknown, key: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${configName}: ${key} must be nonempty text`)
  return value
}

export function parseCSharpSettings(config: ScannerSettings = {}): CSharpConfig {
  for (const key of Object.keys(config)) {
    if (!['input', 'timeoutSeconds', ...Object.keys(defaults)].includes(key))
      throw new Error(`${configName}: unknown setting ${key}`)
  }
  const input = optionalText(config.input, 'input')
  const configuration = optionalText(config.configuration, 'configuration')
  const timeoutSeconds = optionalPositiveInteger(
    config.timeoutSeconds,
    `${configName}: timeoutSeconds must be a positive integer`,
  )
  return {
    ...(input === undefined ? {} : { input }),
    configuration: configuration ?? defaults.configuration,
    maxProjects:
      optionalPositiveInteger(config.maxProjects, `${configName}: maxProjects must be a positive integer`) ??
      defaults.maxProjects,
    maxFiles:
      optionalPositiveInteger(config.maxFiles, `${configName}: maxFiles must be a positive integer`) ??
      defaults.maxFiles,
    ...(timeoutSeconds === undefined ? {} : { timeoutSeconds }),
  }
}
