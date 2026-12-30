import type { LayeredScene } from '../projection/separation.ts'
import { planeMatrix } from '../projection/project.ts'
import { node, pointsAttribute, type SvgNode } from './svg.ts'

/** Neutral strokes are batched by origin; each route keeps its own interaction overlay and identity. */
export function routesSvg(scene: LayeredScene): SvgNode[] {
  const basePathsByOrigin = new Map<string, string[]>()
  const interactiveRoutes = scene.routes.map(({ route, points, arrow, lifts }) => {
    const originPaths = basePathsByOrigin.get(route.origin) ?? []
    const liftPath = lifts.map(({ from, to }) =>
      `M${pointsAttribute([from])}L${pointsAttribute([to])}`).join('')
    originPaths.push(`M${pointsAttribute(points)}`, liftPath)
    basePathsByOrigin.set(route.origin, originPaths)
    const planned = route.origin === 'draft' ? ' planned' : ''
    return node('g', { 'data-id': route.id }, `route${planned}`, [
      node('polyline', { points: pointsAttribute(points) }, 'line'),
      node('path', { d: liftPath }, 'line lift'),
      node('g', { transform: `${planeMatrix('ground', arrow.at, scene.view)} rotate(${arrow.turn})` }, 'arrow', [
        node('path', { d: 'M0 0L-8 5.25L-8 -5.25Z' }),
      ]),
      node('polyline', { points: pointsAttribute(points) }, 'hit'),
      node('title', {}, '', route.description),
    ])
  })
  // Beyond two links per element, let the buildings and interactive highlights stand out.
  const dense = scene.routes.length > 2 * (scene.buildings.length + scene.slabs.length + scene.islands.length)
  const base = [...basePathsByOrigin].map(([origin, lines]) => {
    const tone = origin === 'draft' ? ' planned' : dense ? ' dense' : ''
    return node('path', { d: lines.join('') }, `route route-base${tone}`)
  })
  return [...base, ...interactiveRoutes]
}
