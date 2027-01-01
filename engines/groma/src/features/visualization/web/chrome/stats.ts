import type { ArchitectureGraph } from '../../../model/types.ts'
import type { ProjectProfile } from '../../../workspaces/project-profile.ts'

/** The internal C4 levels that exist. Actors, external systems and what only a draft plans stay outside this summary. */
export function c4Counts(world: Pick<ArchitectureGraph, 'elements'>): {
  system: number
  container: number
  component: number
} {
  const counts = { system: 0, container: 0, component: 0 }
  for (const element of world.elements) {
    if (element.kind === 'actor' || element.external || element.origin === 'draft') continue
    counts[element.kind] += 1
  }
  return counts
}

/**
 * Names the project from its profile beside the internal C4 counts. The header stays empty only when no DevKit Architecture
 * package is loaded, because the reader rejects a DevKit Architecture directory without a valid `project.md`.
 */
export function paintHeaderSummary(
  host: HTMLElement,
  world: Pick<ArchitectureGraph, 'elements'>,
  project: Pick<ProjectProfile, 'title'> | undefined,
): void {
  host.replaceChildren()
  if (project === undefined) return
  const name = document.createElement('span')
  name.className = 'project-name'
  name.textContent = project.title
  const counts = document.createElement('span')
  counts.className = 'world-counts'
  // The inner span lets the header drop the counts whole when only a fragment of them would fit.
  const text = document.createElement('span')
  text.textContent = Object.entries(c4Counts(world))
    .map(([kind, count]) => `${count} ${kind}${count === 1 ? '' : 's'}`)
    .join(' · ')
  counts.append(text)
  host.append(name, counts)
}
