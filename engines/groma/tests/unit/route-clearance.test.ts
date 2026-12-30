import { expect, test } from 'bun:test'
import { nudgeRoutes, type RouteEnd } from '../../src/features/visualization/layout/route/nudge.ts'
import { ROUTE_SPACING, USABLE_CLEARANCE } from '../../src/features/visualization/layout/route/space.ts'

for (const direction of [-1, 1]) {
  test(`a second routing pass keeps every lane inside the allowed clearance on side ${direction}`, () => {
    // A previous pass squeezed three parallel lanes into the buffer outside a building.
    const routes = [1, 2, 3].map(lane => [-10, 110].map(y => ({ x: direction * lane * ROUTE_SPACING, y })))
    const end = (key: string): RouteEnd => ({ key, span: [-50, 50] })
    const ends = routes.map((_, i) => ({ source: end(`source-${i}`), target: end(`target-${i}`) }))
    const box = { key: 'building', x0: direction > 0 ? 0 : -100, x1: direction > 0 ? 100 : 0, y0: 0, y1: 100 }

    nudgeRoutes(routes, [box], ends)

    const offsets = routes.map(points => direction * points[0]!.x)
    expect(Math.max(...offsets)).toBeLessThanOrEqual(USABLE_CLEARANCE)
    expect(offsets[1]! - offsets[0]!).toBeGreaterThanOrEqual(ROUTE_SPACING)
    expect(offsets[2]! - offsets[1]!).toBeGreaterThanOrEqual(ROUTE_SPACING)
  })
}
