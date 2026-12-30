---
type: C4 Component
title: Search
status: stable
tags:
  - core
groma:
  id: search
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/records/services/project-list-queries.ts
    - scanner: typescript
      file: src/features/search/domain/search-filters.ts
    - scanner: typescript
      file: src/features/search/services/search-service.ts
      symbol: SearchService
    - scanner: typescript
      file: src/features/tasks/domain/modified-files.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-id-search.ts
      symbol: createTaskIdSearchVariants
    - scanner: typescript
      file: src/features/tasks/domain/task-search.ts
    - scanner: typescript
      file: src/shared/label-filter.ts
    - scanner: typescript
      file: src/shared/status-filter.ts
    - scanner: typescript
      file: src/features/search/types/search.ts
    - scanner: typescript
      file: src/features/search/cli/search.ts
      symbol: registerSearchCommands
  technology: Fuse.js
  color: blue
  icon: search
description: Fuzzy search and the task filters shared by every surface
---

Builds a fuzzy index of tasks, documents and decisions and keeps it in step with the content store. The CLI, terminal and browser share its task filters for text, status, type, priority, assignee, labels, milestone, parent, modified files and open questions. It also checks the options of `task list`, `draft list` and `search`, so a filter means the same in one project and across a workspace.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/search/services/search-service.ts](../../../../../../../../src/features/search/services/search-service.ts) | [src/infrastructure/cache/content-store.ts](../../../../../../../../src/infrastructure/cache/content-store.ts) | Indexes the snapshot | Subscription |
| [src/features/records/services/project-list-queries.ts](../../../../../../../../src/features/records/services/project-list-queries.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Loads tasks to filter | In-process call |
| [src/features/search/cli/search.ts](../../../../../../../../src/features/search/cli/search.ts) | [src/features/records/services/project-list-queries.ts](../../../../../../../../src/features/records/services/project-list-queries.ts) | Searches tasks and docs | devkit search |
