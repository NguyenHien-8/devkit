import { parentsOfLitElements } from '../../../authoring/tag-selection.ts'
import type { AnnotatedArchitectureModel } from '../../../model/types.ts'
import type { MapFocus } from '../../../visualization/web/iso/painting/map.ts'
import { type Selection, selectedDraft } from '../../../visualization/web/selection.ts'
import { marksOf } from '../../marks.ts'
import { partsOnMap } from './parts-tree.ts'

/**
 * What stays clear while a draft is open: the parts it speaks about, the parts it connects to, and what they stand on.
 * A draft that puts nothing on the map lets nothing step back either.
 */
export function draftFocus(selection: Selection, world: AnnotatedArchitectureModel): MapFocus | undefined {
  const draft = selectedDraft(selection, world)
  if (draft === undefined) return undefined
  const built = draft.parts.flatMap(part => (part.state === 'built' ? part.id : []))
  const ends = [...draft.connections, ...draft.flows.flatMap(flow => flow.steps)].flatMap(({ source, target }) => [
    source,
    target,
  ])
  const lit = new Set([...marksOf(draft, world.elements).keys(), ...built, ...ends])
  if (lit.size === 0) return undefined
  const surfaceOf = new Map(partsOnMap(world, draft).map(({ id, parent }) => [id, parent]))
  return { lit, parents: parentsOfLitElements(lit, id => surfaceOf.get(id) ?? null) }
}
