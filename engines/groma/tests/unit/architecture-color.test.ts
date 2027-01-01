import { expect, test } from 'bun:test'
import type { AnnotatedArchitectureModel, AnnotatedElement, C4Kind } from '../../src/features/model/types.ts'
import { slabsSvg } from '../../src/features/visualization/web/iso/painting/ground.ts'
import { routesSvg } from '../../src/features/visualization/web/iso/painting/routes.ts'
import { projectScene } from '../../src/features/visualization/web/iso/projection/project.ts'
import { NESTED_POSE } from '../../src/features/visualization/web/iso/view-motion/orbit.ts'
import { presentScene } from '../../src/features/visualization/web/iso/view-motion/presentation.ts'
import type { ColorName } from '../../src/shared/colors.ts'
import { box, sheetScene, uses, worldOf } from '../support/helpers.ts'

function element(
  id: string,
  kind: C4Kind,
  parent: string | null,
  children: string[],
  color?: ColorName,
): AnnotatedElement {
  return {
    representationId: id,
    id,
    kind,
    title: id,
    overview: '',
    parent,
    children,
    external: false,
    code: [],
    origin: 'observed',
    ...(color === undefined ? {} : { color }),
  }
}

/** One system with one container that holds one component; only the container may be colored. */
function world(color?: ColorName): AnnotatedArchitectureModel {
  return {
    drafts: [],
    flows: [],
    groups: [],
    relationships: [],
    elements: [
      element('shop', 'system', null, ['api']),
      element('api', 'container', 'shop', ['orders'], color),
      element('orders', 'component', 'api', []),
    ],
  }
}

test.concurrent('an authored color reaches the drawn slab, and an uncolored slab carries none', () => {
  const colored = slabsSvg(projectScene(sheetScene(world('violet'))))[0]
  expect(colored.attributes['data-color']).toBe('violet')

  const plain = slabsSvg(projectScene(sheetScene(world())))[0]
  expect('data-color' in plain.attributes).toBe(false)
})

test.concurrent('only dense background routes recede, keeping every interactive route intact', () => {
  const unit = { x: 0, y: 0, width: 1, height: 1 }
  const draw = (count: number) => {
    const { sheet } = worldOf(
      [box('client', 'actor', unit), box('shop', 'system', unit)],
      Array.from({ length: count }, (_, i) => uses(`link:${i}`, 'client', 'shop')),
    )
    return routesSvg(presentScene(sheet, undefined, NESTED_POSE))
  }
  expect(draw(1)[0].attributes.class).toBe('route route-base')
  const [base, ...links] = draw(12)
  expect(base.attributes.class).toContain('dense')
  expect(links.map(link => link.attributes['data-id'])).toEqual(Array.from({ length: 12 }, (_, i) => `link:${i}`))
  expect(links.every(link => link.attributes.class === 'route')).toBe(true)
})
