---
type: C4 Component
title: Terminal architecture viewer
status: stable
tags:
  - architecture
groma:
  id: groma-terminal
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/app/view-host.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/tui/plugin-settings.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/atoms/colors.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/atoms/text.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/atoms/theme.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/choices.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/flow-navigation.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/keys.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/layout.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/bounds.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/camera.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/boxes.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/cells.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/empty.ts
      symbol: drawEmptyWorld
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/marks.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/morph.ts
      symbol: paintMorph
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/names.ts
      symbol: drawName
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/paint.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/pen.ts
      symbol: Pen
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/drawing/routes.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/arrangement.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/arranger.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/cuts.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/densities.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/layout.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/pack.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/parts.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/layout/text.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/lit.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/map.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/moving-map.ts
      symbol: MovingMap
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/pointer.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/routes/directions.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/routes/obstacles.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/routes/router.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/routes/traffic.ts
      symbol: Traffic
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/routes/way-finder.ts
      symbol: WayFinder
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/routes/wires.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/stops.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/map/zoom.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/model.ts
      symbol: TerminalViewModel
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation-details.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation-history.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation-lit.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation-map.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation-search.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation-selection.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation-tree.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/navigation.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/bands.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/code.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/details.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/hierarchy.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/hints.ts
      symbol: keysLine
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/screen.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/text.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/panes/view.ts
      symbol: screenView
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/terminal-viewer.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/tui/tree.ts
    - scanner: typescript
      file: engines/groma/src/features/work/tui/work/model.ts
    - scanner: typescript
      file: engines/groma/src/features/work/tui/work/navigation.ts
    - scanner: typescript
      file: engines/groma/src/features/work/tui/work/rows.ts
      symbol: taskRows
  color: violet
  icon: terminal
description: Displays the interactive architecture map in the terminal
---

The terminal viewer shares the architecture model, project history, scanner state and task data with the browser.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/app/view-host.ts](../../../../../../../../engines/groma/src/app/view-host.ts) | [engines/groma/src/features/work/sources.ts](../../../../../../../../engines/groma/src/features/work/sources.ts) | Opens a live task session | In-process call |
| [engines/groma/src/app/view-host.ts](../../../../../../../../engines/groma/src/app/view-host.ts) | [engines/groma/src/features/visualization/layout/drafts/lay.ts](../../../../../../../../engines/groma/src/features/visualization/layout/drafts/lay.ts) | Places elements and proposed changes | In-process call |
| [engines/groma/src/app/view-host.ts](../../../../../../../../engines/groma/src/app/view-host.ts) | [engines/groma/src/app/core.ts](../../../../../../../../engines/groma/src/app/core.ts) | Reads the current architecture model | In-process call |
