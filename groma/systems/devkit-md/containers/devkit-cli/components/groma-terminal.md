---
type: C4 Component
title: Terminal architecture viewer
status: stable
groma:
  id: groma-terminal
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/arrangement.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/arranger.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/atoms/colors.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/bands.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/bounds.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/cells.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/choices.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/code.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/cuts.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/densities.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/routes/directions.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/boxes.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/empty.ts
      symbol: drawEmptyWorld
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/marks.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/morph.ts
      symbol: paintMorph
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/names.ts
      symbol: drawName
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/routes.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/flow-navigation.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/hints.ts
      symbol: keysLine
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/layout.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/pack.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/parts.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/layout/text.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/lit.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/camera.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/map.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/pointer.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/moving-map.ts
      symbol: MovingMap
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation-details.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation-history.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation-lit.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation-map.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation-search.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation-selection.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation-tree.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/routes/obstacles.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/paint.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/details.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/hierarchy.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/text.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/view.ts
      symbol: screenView
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/drawing/pen.ts
      symbol: Pen
    - scanner: typescript
      file: engines/groma/src/viewers/tui/plugin-settings.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/routes/router.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/routes/traffic.ts
      symbol: Traffic
    - scanner: typescript
      file: engines/groma/src/viewers/tui/work/rows.ts
      symbol: taskRows
    - scanner: typescript
      file: engines/groma/src/viewers/tui/panes/screen.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/stops.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/terminal-viewer.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/atoms/text.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/atoms/theme.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/keys.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/layout.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/model.ts
      symbol: TerminalViewModel
    - scanner: typescript
      file: engines/groma/src/viewers/tui/navigation.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/tree.ts
    - scanner: typescript
      file: engines/groma/src/view-host.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/routes/way-finder.ts
      symbol: WayFinder
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/routes/wires.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/work/model.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/work/navigation.ts
    - scanner: typescript
      file: engines/groma/src/viewers/tui/map/zoom.ts
description: Displays the interactive architecture map in the terminal
---

The terminal viewer shares the architecture model, project history, scanner state and task data with the browser.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/view-host.ts](../../../../../../engines/groma/src/view-host.ts) | [engines/groma/src/work/sources.ts](../../../../../../engines/groma/src/work/sources.ts) | Opens a live task session | In-process call |
| [engines/groma/src/view-host.ts](../../../../../../engines/groma/src/view-host.ts) | [engines/groma/src/sheet/drafts/lay.ts](../../../../../../engines/groma/src/sheet/drafts/lay.ts) | Places elements and proposed changes | In-process call |
| [engines/groma/src/view-host.ts](../../../../../../engines/groma/src/view-host.ts) | [engines/groma/src/core.ts](../../../../../../engines/groma/src/core.ts) | Reads the current architecture model | In-process call |
