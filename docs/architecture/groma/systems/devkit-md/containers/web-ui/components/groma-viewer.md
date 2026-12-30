---
type: C4 Component
title: Architecture viewer
status: stable
tags:
  - architecture
  - web
groma:
  id: groma-viewer
  parent: web-ui
  code:
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/scan-review.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/web/editing/appearance-preview.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/web/tags/tag-focus.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/web/tags/tag-list.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/web/tags/tag-row.ts
      symbol: tagRow
    - scanner: typescript
      file: engines/groma/src/features/authoring/web/tags/tags-field.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/draft/focus.ts
      symbol: draftFocus
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/draft/list.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/draft/miniature.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/draft/pane.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/draft/parts-tree.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/web/draft/tree.ts
    - scanner: typescript
      file: engines/groma/src/features/history/web/comparison/control.ts
    - scanner: typescript
      file: engines/groma/src/features/history/web/comparison/details.ts
    - scanner: typescript
      file: engines/groma/src/features/history/web/comparison/tree.ts
    - scanner: typescript
      file: engines/groma/src/features/history/web/revision/control.ts
      symbol: createRevisionControl
    - scanner: typescript
      file: engines/groma/src/features/history/web/revision/view.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/web/flow/list.ts
      symbol: createFlowList
    - scanner: typescript
      file: engines/groma/src/features/relationships/web/flow/reader.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/web/flow/row.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/web/flow/state.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/web/scanners/name.ts
      symbol: scannerName
    - scanner: typescript
      file: engines/groma/src/features/search/web/search/control.ts
      symbol: createSearchControl
    - scanner: typescript
      file: engines/groma/src/features/search/web/search/model.ts
    - scanner: typescript
      file: engines/groma/src/features/search/web/search/session.ts
      symbol: createSearchSession
    - scanner: typescript
      file: engines/groma/src/features/search/web/search/view.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/web/settings/control.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/web/settings/model.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/web/settings/plugins.ts
    - scanner: typescript
      file: engines/groma/src/features/validation/web/duplicates/control.ts
      symbol: createDuplicatesControl
    - scanner: typescript
      file: engines/groma/src/features/validation/web/duplicates/model.ts
    - scanner: typescript
      file: engines/groma/src/features/validation/web/duplicates/view.ts
    - scanner: typescript
      file: engines/groma/src/features/validation/web/review/control.ts
    - scanner: typescript
      file: engines/groma/src/features/validation/web/review/links.ts
    - scanner: typescript
      file: engines/groma/src/features/validation/web/review/repair.ts
      symbol: openLinkRepair
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/atoms/brand.ts
      symbol: lockup
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/add.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/c4-filter.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/credits.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/empty.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/frame.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/map-debug.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/map-view.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/motion.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/shell.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/shortcuts.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/stats.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/chrome/theme-control.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/data.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/embedding.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/codemirror-setup.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/commands.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/context.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/details-history.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/editor.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/html-to-markdown.ts
      symbol: htmlToMarkdown
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/render-markdown.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/styles.ts
      symbol: markdownCss
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/markdown/toolbar.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/render.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/selection.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/source/control.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/source/diff-view.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/source/highlight.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/source/view.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/startup/page.ts
      symbol: renderSetupPage
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/startup/plugins.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/startup/progress.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/startup/restore.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/url.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/task-diff/control.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/task-diff/updates.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/task-diff/view.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/badge.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/component-tasks.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/devkit-mark.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/island.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/pin-layout.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/pins.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/selection.ts
    - scanner: typescript
      file: engines/groma/src/features/work/web/work/summary.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/web/project/editor.ts
  color: violet
  icon: map
description: Coordinates map navigation, search and editing in the browser
---

The viewer displays the selected project, revisions, tasks and findings. Its same-origin frame exchanges navigation, task selection, search and theme events with the DevKit shell.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/visualization/web/data.ts](../../../../../../../../engines/groma/src/features/visualization/web/data.ts) | [engines/groma/src/features/visualization/web/map-session.ts](../../../../../../../../engines/groma/src/features/visualization/web/map-session.ts) | Reads map state and live changes | HTTP and server-sent events |
| [engines/groma/src/features/visualization/web/render.ts](../../../../../../../../engines/groma/src/features/visualization/web/render.ts) | [engines/groma/src/features/visualization/web/iso/painting/map.ts](../../../../../../../../engines/groma/src/features/visualization/web/iso/painting/map.ts) | Renders the scene and binds camera controls | In-process call |
| [engines/groma/src/features/visualization/web/embedding.ts](../../../../../../../../engines/groma/src/features/visualization/web/embedding.ts) | [src/features/architecture/web/components/ArchitecturePage.tsx](../../../../../../../../src/features/architecture/web/components/ArchitecturePage.tsx) | Opens a linked task in DevKit | postMessage |
| [engines/groma/src/features/visualization/web/render.ts](../../../../../../../../engines/groma/src/features/visualization/web/render.ts) | [engines/groma/src/features/work/pins.ts](../../../../../../../../engines/groma/src/features/work/pins.ts) | Places published tasks on the elements they reference | In-process call |
