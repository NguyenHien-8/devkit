---
type: C4 Component
title: Content store
status: stable
tags:
  - core
groma:
  id: content-store
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/infrastructure/cache/config-watcher.ts
    - scanner: typescript
      file: src/infrastructure/cache/content-store.ts
    - scanner: typescript
      file: src/infrastructure/cache/task-watcher.ts
    - scanner: typescript
      file: src/features/records/domain/content-changes.ts
    - scanner: typescript
      file: src/infrastructure/cache/directory-watcher.ts
  technology: fs.watch
  color: blue
  icon: cache
description: In-memory snapshot of tasks, docs and decisions, kept fresh by file watchers
---

Loads the project's tasks, documents and decisions into a snapshot. Each store subscribes to saves on its filesystem and unsubscribes when disposed. Interactive sessions also watch the records directory and configuration file. Long-running processes therefore see edits made anywhere else, whether by another CLI process, an agent or a text editor. Subscribers such as the web server, search and the terminal app are told about each change. It keeps two files that claim the same ID apart instead of letting one hide the other.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/cache/content-store.ts](../../../../../../../../src/infrastructure/cache/content-store.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Loads records | In-process call |
| [src/infrastructure/cache/content-store.ts](../../../../../../../../src/infrastructure/cache/content-store.ts) | [devkit/ folder](../../../../../externals/devkit-folder.md "devkit-folder") | Watches for changes | fs.watch |
| [src/infrastructure/cache/content-store.ts](../../../../../../../../src/infrastructure/cache/content-store.ts) | [src/infrastructure/markdown/parser.ts](../../../../../../../../src/infrastructure/markdown/parser.ts) | Parses changed files | In-process call |
| [src/infrastructure/cache/content-store.ts](../../../../../../../../src/infrastructure/cache/content-store.ts) | [src/app/api/project.ts](../../../../../../../../src/app/api/project.ts) | Reports file changes | Event callback |
| [src/infrastructure/cache/task-watcher.ts](../../../../../../../../src/infrastructure/cache/task-watcher.ts) | [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | Reports changed tasks | Callback |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/cache/config-watcher.ts](../../../../../../../../src/infrastructure/cache/config-watcher.ts) | [src/infrastructure/storage/watch-project-records.ts](../../../../../../../../src/infrastructure/storage/watch-project-records.ts) | Invokes supplied callback: onConfigChanged | typescript |
