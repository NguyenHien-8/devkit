---
type: C4 Component
title: Change watching
status: stable
tags:
  - core
groma:
  id: change-watching
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/workspaces/services/workspace-watch.ts
    - scanner: typescript
      file: src/infrastructure/git/branch-watch.ts
      symbol: BranchWatch
    - scanner: typescript
      file: src/infrastructure/git/refresh.ts
    - scanner: typescript
      file: src/infrastructure/storage/watch-project-records.ts
  technology: fs.watch, git CLI
  color: blue
  icon: eye
description: Tells long-running views when project files or Git branches change
---

The workspace Overview, lists and board stay open while other programs edit the projects. This part watches each project's record folders and config file, and checks in the background whether branches or linked worktrees changed. It only reports that something changed; the view then reads the data again. Background fetches from origin run at most once a minute, shared by all checkouts of the same repository. JSON watch streams and the embedded Groma map use it too.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/storage/watch-project-records.ts](../../../../../../../../src/infrastructure/storage/watch-project-records.ts) | [devkit/ folder](../../../../../externals/devkit-folder.md "devkit-folder") | Watches record folders | fs.watch |
| [src/infrastructure/git/branch-watch.ts](../../../../../../../../src/infrastructure/git/branch-watch.ts) | [src/infrastructure/git/record-reader.ts](../../../../../../../../src/infrastructure/git/record-reader.ts) | Reads branch tips | In-process call |
| [src/features/workspaces/services/workspace-watch.ts](../../../../../../../../src/features/workspaces/services/workspace-watch.ts) | [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | Finds workspace projects | In-process call |
