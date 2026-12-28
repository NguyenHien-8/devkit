---
type: C4 Component
title: Map layout and themes
status: stable
groma:
  id: groma-layout
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/sheet/building.ts
    - scanner: typescript
      file: engines/groma/src/themes/bundled.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/checks.ts
    - scanner: typescript
      file: engines/groma/src/sheet/compose.ts
    - scanner: typescript
      file: engines/groma/src/themes/configured.ts
    - scanner: typescript
      file: engines/groma/src/themes/devkit.ts
      symbol: devkitThemes
    - scanner: typescript
      file: engines/groma/src/sheet/route/costs.ts
    - scanner: typescript
      file: engines/groma/src/themes/definition.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/boxes.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/layer.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/finish.ts
    - scanner: typescript
      file: engines/groma/src/sheet/forces.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/geometry.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/insert.ts
    - scanner: typescript
      file: engines/groma/src/viewers/atoms/kind.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/lay.ts
    - scanner: typescript
      file: engines/groma/src/sheet/measure.ts
    - scanner: typescript
      file: engines/groma/src/themes/mix.ts
      symbol: mixColour
    - scanner: typescript
      file: engines/groma/src/sheet/name-order.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/nudge.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/order.ts
    - scanner: typescript
      file: engines/groma/src/sheet/pack-forces.ts
      symbol: balance
    - scanner: typescript
      file: engines/groma/src/sheet/pack-paths.ts
      symbol: PackingPaths
    - scanner: typescript
      file: engines/groma/src/sheet/route/paths.ts
      symbol: RoutePaths
    - scanner: typescript
      file: engines/groma/src/sheet/place.ts
      symbol: placeWorld
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/places.ts
      symbol: settledPlaces
    - scanner: typescript
      file: engines/groma/src/sheet/route/ports.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/queue.ts
      symbol: SearchQueue
    - scanner: typescript
      file: engines/groma/src/sheet/rank.ts
      symbol: flowRanks
    - scanner: typescript
      file: engines/groma/src/sheet/route/relationships.ts
      symbol: mapRelationships
    - scanner: typescript
      file: engines/groma/src/sheet/route/graph.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/route.ts
      symbol: routeAll
    - scanner: typescript
      file: engines/groma/src/sheet/scene.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/seam.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/settle.ts
      symbol: settle
    - scanner: typescript
      file: engines/groma/src/shared-islands.ts
    - scanner: typescript
      file: engines/groma/src/sheet/grid.ts
    - scanner: typescript
      file: engines/groma/src/sheet/pack.ts
    - scanner: typescript
      file: engines/groma/src/sheet/types.ts
    - scanner: typescript
      file: engines/groma/src/sheet/route/space.ts
    - scanner: typescript
      file: engines/groma/src/colors.ts
    - scanner: typescript
      file: engines/groma/src/icons.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/surface.ts
    - scanner: typescript
      file: engines/groma/src/themes/management.ts
    - scanner: typescript
      file: engines/groma/src/sheet/drafts/wish.ts
      symbol: wishFor
description: Places elements and routes connections on the shared sheet
---

Layout computes positions, boundaries, labels and routes for the selected architecture, including draft overlays. Themes supply colors and visual styles.
