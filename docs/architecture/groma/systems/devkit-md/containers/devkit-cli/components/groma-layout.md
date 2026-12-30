---
type: C4 Component
title: Map layout and themes
status: stable
tags:
  - architecture
groma:
  id: groma-layout
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/features/model/shared-islands.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/themes/bundled.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/themes/configured.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/themes/definition.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/themes/devkit.ts
      symbol: devkitThemes
    - scanner: typescript
      file: engines/groma/src/features/settings/themes/management.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/themes/mix.ts
      symbol: mixColour
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/building.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/compose.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/boxes.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/insert.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/lay.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/layer.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/places.ts
      symbol: settledPlaces
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/seam.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/settle.ts
      symbol: settle
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/surface.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/drafts/wish.ts
      symbol: wishFor
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/forces.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/grid.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/measure.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/name-order.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/pack-forces.ts
      symbol: balance
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/pack-paths.ts
      symbol: PackingPaths
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/pack.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/place.ts
      symbol: placeWorld
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/rank.ts
      symbol: flowRanks
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/checks.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/costs.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/finish.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/geometry.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/graph.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/nudge.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/order.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/paths.ts
      symbol: RoutePaths
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/ports.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/queue.ts
      symbol: SearchQueue
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/relationships.ts
      symbol: mapRelationships
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/route.ts
      symbol: routeAll
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/route/space.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/scene.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/layout/types.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/atoms/kind.ts
    - scanner: typescript
      file: engines/groma/src/shared/colors.ts
    - scanner: typescript
      file: engines/groma/src/shared/icons.ts
  color: violet
  icon: layers
description: Places elements and routes connections on the shared sheet
---

Layout computes positions, boundaries, labels and routes for the selected architecture, including draft overlays. Themes supply colors and visual styles.
