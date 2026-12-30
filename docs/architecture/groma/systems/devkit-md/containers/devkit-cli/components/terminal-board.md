---
type: C4 Component
title: Terminal board
status: stable
tags:
  - tui
groma:
  id: terminal-board
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/readme.ts
      symbol: updateReadmeWithBoard
    - scanner: typescript
      file: src/features/tasks/services/board.ts
    - scanner: typescript
      file: src/features/tasks/tui/board-column.ts
    - scanner: typescript
      file: src/features/tasks/tui/board-lanes.ts
    - scanner: typescript
      file: src/features/tasks/tui/board.ts
    - scanner: typescript
      file: src/features/tasks/tui/lane-rows.ts
  technology: neo-neo-bblessed
  color: yellow
  icon: board
description: Kanban board in the terminal, plus its Markdown export
---

The Kanban tab, which `devkit board` opens directly: status columns, optional milestone grouping, filters, multi-select moves and a task popup that stays in sync with file changes. The board creates tasks through the task composer. The same column grouping produces `devkit board export`, a Markdown board written to a file or into the README.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Moves and edits tasks | In-process call |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | Opens the composer | In-process call |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | Reports selection and filters | Callback |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | Opens the task popup | In-process call |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/features/tasks/domain/task-search.ts](../../../../../../../../src/features/tasks/domain/task-search.ts) | Filters tasks | In-process call |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/features/tasks/tui/task-flow.ts](../../../../../../../../src/features/tasks/tui/task-flow.ts) | Opens dependency steps | In-process call |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/features/tasks/tui/task-architecture.ts](../../../../../../../../src/features/tasks/tui/task-architecture.ts) | Opens touched map parts | In-process call |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/shared/tui/tui.ts](../../../../../../../../src/shared/tui/tui.ts) | Creates the screen | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | Invokes supplied callbacks: createTask, onFilterChange, onTaskSelect, subscribeUpdates | typescript |
