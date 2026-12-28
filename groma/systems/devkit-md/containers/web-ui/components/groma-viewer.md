---
type: C4 Component
title: Architecture viewer
status: stable
groma:
  id: groma-viewer
  parent: web-ui
  code:
    - scanner: typescript
      file: engines/groma/src/viewers/web/editing/appearance-preview.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/badge.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/c4-filter.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/add.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/empty.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/motion.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/codemirror-setup.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/comparison/control.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/comparison/details.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/comparison/tree.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/component-tasks.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/context.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/credits.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/details-history.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/source/diff-view.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/draft/focus.ts
      symbol: draftFocus
    - scanner: typescript
      file: engines/groma/src/viewers/web/draft/list.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/draft/pane.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/draft/tree.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/duplicates/control.ts
      symbol: createDuplicatesControl
    - scanner: typescript
      file: engines/groma/src/viewers/web/duplicates/model.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/duplicates/view.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/embedding.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/flow/list.ts
      symbol: createFlowList
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/frame.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/html-to-markdown.ts
      symbol: htmlToMarkdown
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/island.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/review/links.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/map-debug.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/map-view.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/commands.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/draft/miniature.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/scanners/name.ts
      symbol: scannerName
    - scanner: typescript
      file: engines/groma/src/viewers/web/draft/parts-tree.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/pin-layout.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/project/editor.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/flow/reader.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/render-markdown.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/render.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/review/repair.ts
      symbol: openLinkRepair
    - scanner: typescript
      file: engines/groma/src/viewers/web/startup/restore.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/review/control.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/revision/control.ts
      symbol: createRevisionControl
    - scanner: typescript
      file: engines/groma/src/viewers/web/revision/view.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/flow/row.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/search/control.ts
      symbol: createSearchControl
    - scanner: typescript
      file: engines/groma/src/viewers/web/search/model.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/search/session.ts
      symbol: createSearchSession
    - scanner: typescript
      file: engines/groma/src/viewers/web/search/view.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/settings/control.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/settings/plugins.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/shell.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/shortcuts.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/source/control.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/source/view.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/startup/page.ts
      symbol: renderSetupPage
    - scanner: typescript
      file: engines/groma/src/viewers/web/startup/plugins.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/startup/progress.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/flow/state.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/stats.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/styles.ts
      symbol: markdownCss
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/summary.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/tags/tag-focus.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/tags/tag-list.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/tags/tag-row.ts
      symbol: tagRow
    - scanner: typescript
      file: engines/groma/src/viewers/web/tags/tags-field.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/task-diff/control.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/task-diff/view.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/chrome/theme-control.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/toolbar.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/task-diff/updates.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/url.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/data.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/markdown/editor.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/selection.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/settings/model.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/source/highlight.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/pins.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/selection.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/atoms/brand.ts
      symbol: lockup
    - scanner: typescript
      file: engines/groma/src/viewers/web/work/devkit-mark.ts
description: Coordinates map navigation, search and editing in the browser
---

The viewer displays the selected project, revisions, tasks and findings. Its same-origin frame exchanges navigation, task selection, search and theme events with the DevKit shell.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/viewers/web/data.ts](../../../../../../engines/groma/src/viewers/web/data.ts) | [engines/groma/src/viewers/web/map-session.ts](../../../../../../engines/groma/src/viewers/web/map-session.ts) | Reads map state and live changes | HTTP and server-sent events |
| [engines/groma/src/viewers/web/render.ts](../../../../../../engines/groma/src/viewers/web/render.ts) | [engines/groma/src/viewers/web/iso/painting/map.ts](../../../../../../engines/groma/src/viewers/web/iso/painting/map.ts) | Renders the scene and binds camera controls | In-process call |
| [engines/groma/src/viewers/web/embedding.ts](../../../../../../engines/groma/src/viewers/web/embedding.ts) | [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | Opens a linked task in DevKit | postMessage |
| [engines/groma/src/viewers/web/render.ts](../../../../../../engines/groma/src/viewers/web/render.ts) | [engines/groma/src/work/pins.ts](../../../../../../engines/groma/src/work/pins.ts) | Places published tasks on the elements they reference | In-process call |
