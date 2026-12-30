---
type: C4 Component
title: Task flow
status: stable
tags:
  - tasks
groma:
  id: task-flow
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/tasks/cli/format-flow.ts
    - scanner: typescript
      file: src/features/tasks/cli/task-flow.ts
      symbol: runTaskFlow
    - scanner: typescript
      file: src/features/tasks/domain/task-flow.ts
    - scanner: typescript
      file: src/features/tasks/tui/task-flow.ts
      symbol: openTaskFlow
  color: red
  icon: workflow
description: Puts open tasks into steps by their dependencies
---

Shows in which order the open tasks of a project can be done. A task gets a step only after all its prerequisites have one, so tasks in a dependency cycle stay without a step. Filters choose the tasks, and their prerequisites are added to keep the order complete. `devkit task flow` prints the steps as text or JSON, the terminal board and task list open them in a popup, and the browser draws them in its Flow layout.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/domain/task-flow.ts](../../../../../../../../src/features/tasks/domain/task-flow.ts) | [src/features/tasks/domain/dependency-graph.ts](../../../../../../../../src/features/tasks/domain/dependency-graph.ts) | Follows prerequisites | In-process call |
| [src/features/tasks/cli/task-flow.ts](../../../../../../../../src/features/tasks/cli/task-flow.ts) | [src/features/tasks/domain/task-search.ts](../../../../../../../../src/features/tasks/domain/task-search.ts) | Filters tasks | In-process call |
| [src/features/tasks/cli/task-flow.ts](../../../../../../../../src/features/tasks/cli/task-flow.ts) | [src/features/workspaces/services/workspace.ts](../../../../../../../../src/features/workspaces/services/workspace.ts) | Loads project tasks | In-process call |
