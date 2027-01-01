import type { ScanSummary } from '../model/types.ts'
import { architectureFindingsFor } from '../validation/architecture-findings.ts'
import { previewScan } from './reconciliation/scan-plan.ts'
import type { ScannerInstallOptions, ScannerResolutionOptions } from './runtime/modules/inventory.ts'
import { loadScannerRegistry } from './runtime/registry.ts'
import { createScannerSession } from './runtime/session.ts'

export function formatScanSummary(summary: ScanSummary): string {
  const counts = `created ${summary.created}, refreshed ${summary.refreshed}`
  const findings = summary.findings ? `, findings ${summary.findings}` : ''
  const conflicts = summary.evidenceConflicts?.length ? `, evidence conflicts ${summary.evidenceConflicts.length}` : ''
  return `${counts}${findings}${conflicts}`
}

type ScannerDiagnostic = NonNullable<ScanSummary['scannerDiagnostics']>[number]

/** One line per scanner and code: diagnostic count, then the first listed diagnostic as an example. */
function formatScannerDiagnostics(diagnostics: ScannerDiagnostic[]): string[] {
  const groups = new Map<string, { first: ScannerDiagnostic; count: number }>()
  for (const entry of diagnostics) {
    const key = JSON.stringify([entry.scanner.id, entry.diagnostic.code])
    const group = groups.get(key)
    if (group) group.count++
    else groups.set(key, { first: entry, count: 1 })
  }
  return [...groups.values()].map(({ first: { scanner, diagnostic }, count }) => {
    const location = [diagnostic.file, diagnostic.line].filter(value => value !== undefined).join(':')
    const [firstLine] = diagnostic.message.split('\n')
    const example = location ? `${location}: ${firstLine}` : firstLine
    return `${scanner.id} · ${diagnostic.severity} · ${diagnostic.code} ×${count}: ${example}`
  })
}

export function formatScanReport(repositoryRoot: string, summary: ScanSummary): string {
  // The report stays short: findings are counted here and read through devkit architecture lint, which pages them.
  const found = architectureFindingsFor(repositoryRoot).length
  const findings = found === 0 ? [] : ['Run devkit architecture lint to review the findings.']
  const conflicts = summary.evidenceConflicts?.map(conflict => `${conflict.code}: ${conflict.message}`) ?? []
  const diagnostics = formatScannerDiagnostics(summary.scannerDiagnostics ?? [])
  const failures = summary.scannerFailures?.map(failure => `${failure.message} (saved scanner data kept)`) ?? []
  const unassigned = summary.unassigned?.map(file => `unassigned: ${file}`) ?? []
  return [formatScanSummary(summary), ...failures, ...diagnostics, ...conflicts, ...unassigned, ...findings].join('\n')
}

export async function previewRepository(root: string, accept?: import('../drafts/accept.ts').AcceptInput) {
  const { plan } = await previewScan(root, await loadScannerRegistry(root), { accept })
  return plan
}

export async function scanRepository(
  repositoryRoot: string,
  options: ScannerResolutionOptions = {},
): Promise<ScanSummary> {
  const registry = await loadScannerRegistry(repositoryRoot, options)
  const { plan, batch } = await previewScan(repositoryRoot, registry)
  if (batch.observations.length) await plan.apply()
  if (plan.preview.unassigned.length) plan.summary.unassigned = plan.preview.unassigned
  return plan.summary
}

export async function watchScan(
  repositoryRoot: string,
  options: {
    onFold?: (summary: ScanSummary) => void | Promise<void>
    onError?: (error: unknown) => void
  } & ScannerInstallOptions = {},
): Promise<{ close(): Promise<void> }> {
  const session = await createScannerSession(repositoryRoot, { ...options, scan: false, applyLive: true })
  await session.ready
  return { close: () => session.close() }
}
