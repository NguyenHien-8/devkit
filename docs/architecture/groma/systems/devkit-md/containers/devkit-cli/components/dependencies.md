---
type: C4 Component
title: Dependencies and readiness
status: stable
tags:
  - tasks
groma:
  id: dependencies
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/tasks/domain/dependency-graph.ts
    - scanner: typescript
      file: src/features/tasks/domain/readiness.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-detail.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-links.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-record-index.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-subtasks.ts
  color: red
  icon: network
description: Dependency graphs, readiness and subtask summaries for task details
---

Builds the task details used by the CLI, terminal and web server. It resolves prerequisites, dependents and subtasks, reports whether a task is ready or blocked and detects dependency cycles. It also decides which links change when a record is deleted or gets a new ID: a deletion drops them, and a move points them at the new ID.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Queries the task corpus | In-process call |
| [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | [src/features/records/domain/record-links.ts](../../../../../../../../src/features/records/domain/record-links.ts) | Resolves linked records | In-process call |
