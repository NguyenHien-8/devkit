---
type: C4 Component
title: Architecture site
status: stable
tags:
  - architecture
groma:
  id: groma-site
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/features/authoring/web/authoring.ts
    - scanner: typescript
      file: engines/groma/src/features/export/web/export.ts
    - scanner: typescript
      file: engines/groma/src/features/export/web/project-site.ts
    - scanner: typescript
      file: engines/groma/src/features/export/web/sharing/cover.ts
    - scanner: typescript
      file: engines/groma/src/features/export/web/sharing/images.ts
      symbol: generateCover
    - scanner: typescript
      file: engines/groma/src/features/export/web/sharing/metadata.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/map-session.ts
      symbol: createWebMapSession
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/page.ts
      symbol: renderPage
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/payload.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/renderer-asset.ts
      symbol: browserRenderer
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/runtime.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/web/server.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/web/supergraph-routes.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/web/workspace/mount.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/web/workspace/server.ts
  color: violet
  icon: server
description: Hosts project maps and exports static snapshots
---

The workspace router resolves project and linked repository paths. Each project site manages setup, map state and live events. Static exports use the same renderer with read-only data from the working tree or a Git revision.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/visualization/web/map-session.ts](../../../../../../../../engines/groma/src/features/visualization/web/map-session.ts) | [engines/groma/src/features/work/sources.ts](../../../../../../../../engines/groma/src/features/work/sources.ts) | Starts the task session for the current map | In-process call |
| [engines/groma/src/features/visualization/web/map-session.ts](../../../../../../../../engines/groma/src/features/visualization/web/map-session.ts) | [engines/groma/src/features/scanning/runtime/session.ts](../../../../../../../../engines/groma/src/features/scanning/runtime/session.ts) | Watches source and scanner configuration changes | In-process call |
| [engines/groma/src/features/visualization/web/map-session.ts](../../../../../../../../engines/groma/src/features/visualization/web/map-session.ts) | [engines/groma/src/features/history/revisions.ts](../../../../../../../../engines/groma/src/features/history/revisions.ts) | Reads the selected Git revision | In-process call |
| [engines/groma/src/features/visualization/web/map-session.ts](../../../../../../../../engines/groma/src/features/visualization/web/map-session.ts) | [engines/groma/src/features/authoring/authoring.ts](../../../../../../../../engines/groma/src/features/authoring/authoring.ts) | Applies validated map edits | In-process call |
| [engines/groma/src/features/visualization/web/runtime.ts](../../../../../../../../engines/groma/src/features/visualization/web/runtime.ts) | [engines/groma/src/app/core.ts](../../../../../../../../engines/groma/src/app/core.ts) | Loads the annotated architecture model | In-process call |
| [engines/groma/src/features/visualization/web/runtime.ts](../../../../../../../../engines/groma/src/features/visualization/web/runtime.ts) | [engines/groma/src/features/visualization/layout/scene.ts](../../../../../../../../engines/groma/src/features/visualization/layout/scene.ts) | Builds the shared scene | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/authoring/web/authoring.ts](../../../../../../../../engines/groma/src/features/authoring/web/authoring.ts) | [engines/groma/src/features/visualization/web/render.ts](../../../../../../../../engines/groma/src/features/visualization/web/render.ts) | Invokes supplied callbacks: live, repaint, select, showStoredWorld, world | typescript |
