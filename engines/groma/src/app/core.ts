import { annotateArchitecture, attachCodeLines } from '../features/authoring/annotate.ts'
import type { AnnotatedArchitectureModel, FilesystemAccessHandler } from '../features/model/types.ts'
import { loadArchitecture } from '../features/okf/architecture-reader.ts'
import { architectureFindingsFor } from '../features/validation/architecture-findings.ts'
import {
  attachStandaloneLinkedProjects,
  loadSupergraphFromTree,
  superprojectTreeIfConfigured,
} from '../features/workspaces/supergraph.ts'

export { reconcileScanObservations } from '../features/scanning/reconciliation/scan-reconciler.ts'
export { annotateArchitecture }

export async function loadAnnotatedArchitecture(
  repositoryRoot: string,
  options: { onFilesystemAccess?: FilesystemAccessHandler; reviewLinks?: boolean } = {},
): Promise<AnnotatedArchitectureModel> {
  const superTree = await superprojectTreeIfConfigured(repositoryRoot)
  if (superTree !== undefined) {
    return loadSupergraphFromTree(superTree, options)
  }
  const model = annotateArchitecture(await loadArchitecture(repositoryRoot, options), {
    reviewRoot: options.reviewLinks ? repositoryRoot : undefined,
  })
  await Promise.all([
    attachCodeLines(repositoryRoot, model.elements),
    attachStandaloneLinkedProjects(repositoryRoot, model.elements),
  ])
  const findings = architectureFindingsFor(repositoryRoot)
  return findings.length === 0 ? model : { ...model, findings }
}
