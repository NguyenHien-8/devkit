---
type: C4 Component
title: Architecture site
status: stable
groma:
  id: groma-site
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/viewers/web/sharing/cover.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/export.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/sharing/images.ts
      symbol: generateCover
    - scanner: typescript
      file: engines/groma/src/viewers/web/map-session.ts
      symbol: createWebMapSession
    - scanner: typescript
      file: engines/groma/src/viewers/web/sharing/metadata.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/workspace/mount.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/payload.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/project-site.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/renderer-asset.ts
      symbol: browserRenderer
    - scanner: typescript
      file: engines/groma/src/viewers/web/runtime.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/supergraph-routes.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/server.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/authoring.ts
    - scanner: typescript
      file: engines/groma/src/viewers/web/page.ts
      symbol: renderPage
    - scanner: typescript
      file: engines/groma/src/viewers/web/workspace/server.ts
description: Hosts project maps and exports static snapshots
---

The workspace router resolves project and linked repository paths. Each project site manages setup, map state and live events. Static exports use the same renderer with read-only data from the working tree or a Git revision.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/viewers/web/map-session.ts](../../../../../../engines/groma/src/viewers/web/map-session.ts) | [engines/groma/src/work/sources.ts](../../../../../../engines/groma/src/work/sources.ts) | Starts the task session for the current map | In-process call |
| [engines/groma/src/viewers/web/map-session.ts](../../../../../../engines/groma/src/viewers/web/map-session.ts) | [engines/groma/src/scanner/session.ts](../../../../../../engines/groma/src/scanner/session.ts) | Watches source and scanner configuration changes | In-process call |
| [engines/groma/src/viewers/web/map-session.ts](../../../../../../engines/groma/src/viewers/web/map-session.ts) | [engines/groma/src/history/revisions.ts](../../../../../../engines/groma/src/history/revisions.ts) | Reads the selected Git revision | In-process call |
| [engines/groma/src/viewers/web/map-session.ts](../../../../../../engines/groma/src/viewers/web/map-session.ts) | [engines/groma/src/authoring.ts](../../../../../../engines/groma/src/authoring.ts) | Applies validated map edits | In-process call |
| [engines/groma/src/viewers/web/runtime.ts](../../../../../../engines/groma/src/viewers/web/runtime.ts) | [engines/groma/src/core.ts](../../../../../../engines/groma/src/core.ts) | Loads the annotated architecture model | In-process call |
| [engines/groma/src/viewers/web/runtime.ts](../../../../../../engines/groma/src/viewers/web/runtime.ts) | [engines/groma/src/sheet/scene.ts](../../../../../../engines/groma/src/sheet/scene.ts) | Builds the shared scene | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/viewers/web/authoring.ts](../../../../../../engines/groma/src/viewers/web/authoring.ts) | [engines/groma/src/viewers/web/render.ts](../../../../../../engines/groma/src/viewers/web/render.ts) | Invokes supplied callbacks: live, repaint, select, showStoredWorld, world | typescript |
