---
type: C4 Component
title: Web server
status: stable
tags:
  - server
groma:
  id: web-server
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/api/index.ts
    - scanner: typescript
      file: src/app/api/project.ts
    - scanner: typescript
      file: src/features/records/api/record-events.ts
      symbol: workspaceRecordEvents
    - scanner: typescript
      file: src/features/records/api/record-responses.ts
    - scanner: typescript
      file: src/features/records/api/record-routes.ts
    - scanner: typescript
      file: src/features/tasks/api/task-rows.ts
    - scanner: typescript
      file: src/infrastructure/system/browser-launch.ts
    - scanner: typescript
      file: src/shared/browser-host.ts
    - scanner: typescript
      file: src/shared/browser-loading-state.ts
    - scanner: typescript
      file: src/features/drafts/api/routes.ts
      symbol: draftsRoutes
    - scanner: typescript
      file: src/features/milestones/api/routes.ts
      symbol: milestonesRoutes
    - scanner: typescript
      file: src/features/search/api/routes.ts
    - scanner: typescript
      file: src/features/settings/api/routes.ts
      symbol: settingsRoutes
    - scanner: typescript
      file: src/features/statistics/api/routes.ts
      symbol: statisticsRoutes
    - scanner: typescript
      file: src/features/tasks/api/routes.ts
      symbol: taskRoutes
  technology: Bun.serve, HTTP, WebSocket
  color: orange
  icon: server
description: Local HTTP and WebSocket server behind devkit browser
---

Started by `devkit browser`. It listens on 127.0.0.1, port 6420 by default. Another host can be set, and then it warns that anyone who can reach the server can change the project. It serves the bundled web app and a JSON API for tasks, drafts, docs, decisions, milestones, config, search, statistics, attachments and project setup. The project server mounts the feature routes and manages connections and cache lifetimes. In a workspace every project has its own Core, API path and live connection. When a project's data changes, it sends tasks-updated, milestones-updated or config-updated over WebSocket so open pages refresh.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/app/web/main.tsx](../../../../../../../../src/app/web/main.tsx) | Serves the app bundle | HTTP |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Pushes change notices | WebSocket |
| [src/app/api/project.ts](../../../../../../../../src/app/api/project.ts) | [src/infrastructure/cache/content-store.ts](../../../../../../../../src/infrastructure/cache/content-store.ts) | Reads the snapshot | In-process call |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/features/workspaces/services/workspace-watch.ts](../../../../../../../../src/features/workspaces/services/workspace-watch.ts) | Watches workspace projects | In-process call |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | Finds workspace projects | In-process call |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/features/workspaces/services/superproject-queries.ts](../../../../../../../../src/features/workspaces/services/superproject-queries.ts) | Lists workspace records | In-process call |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/features/architecture/api/groma-plugin.ts](../../../../../../../../src/features/architecture/api/groma-plugin.ts) | Serves the Groma map | In-process call |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/app/tui/startup.ts](../../../../../../../../src/app/tui/startup.ts) | Refreshes instruction files | In-process call |
| [src/app/api/project.ts](../../../../../../../../src/app/api/project.ts) | [src/app/init.ts](../../../../../../../../src/app/init.ts) | Initializes projects | In-process call |
| [src/app/api/project.ts](../../../../../../../../src/app/api/project.ts) | [src/features/workspaces/web/contexts/WorkspaceContext.tsx](../../../../../../../../src/features/workspaces/web/contexts/WorkspaceContext.tsx) | Pushes project changes | WebSocket |
| [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | [src/features/workspaces/services/workspace-records.ts](../../../../../../../../src/features/workspaces/services/workspace-records.ts) | Moves records between projects | In-process call |
| [src/features/tasks/api/routes.ts](../../../../../../../../src/features/tasks/api/routes.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Reads and changes tasks | In-process call |
| [src/features/search/api/routes.ts](../../../../../../../../src/features/search/api/routes.ts) | [src/features/records/services/project-list-queries.ts](../../../../../../../../src/features/records/services/project-list-queries.ts) | Searches content | In-process call |
| [src/features/statistics/api/routes.ts](../../../../../../../../src/features/statistics/api/routes.ts) | [src/features/statistics/services/statistics-loader.ts](../../../../../../../../src/features/statistics/services/statistics-loader.ts) | Computes statistics | In-process call |
| [src/features/tasks/api/routes.ts](../../../../../../../../src/features/tasks/api/routes.ts) | [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | Builds task details | In-process call |
| [src/features/settings/api/routes.ts](../../../../../../../../src/features/settings/api/routes.ts) | [src/features/settings/domain/config-schema.ts](../../../../../../../../src/features/settings/domain/config-schema.ts) | Checks setting changes | In-process call |
| [src/features/tasks/api/routes.ts](../../../../../../../../src/features/tasks/api/routes.ts) | [src/features/tasks/domain/task-lifecycle.ts](../../../../../../../../src/features/tasks/domain/task-lifecycle.ts) | Checks task changes | In-process call |
| [src/features/tasks/api/routes.ts](../../../../../../../../src/features/tasks/api/routes.ts) | [src/features/architecture/domain/groma-references.ts](../../../../../../../../src/features/architecture/domain/groma-references.ts) | Classifies task references | In-process call |
| [src/features/milestones/api/routes.ts](../../../../../../../../src/features/milestones/api/routes.ts) | [src/features/milestones/services/milestones.ts](../../../../../../../../src/features/milestones/services/milestones.ts) | Renames and removes milestones | In-process call |
