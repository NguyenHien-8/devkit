---
type: C4 Component
title: Kanban board
status: stable
tags:
  - web
  - pages
groma:
  id: kanban-board
  parent: web-ui
  code:
    - scanner: react
      file: src/features/milestones/web/components/MilestoneLanes.tsx
    - scanner: typescript
      file: src/features/milestones/web/components/MilestoneLanes.tsx
      symbol: MilestoneLanes
    - scanner: typescript
      file: src/features/milestones/web/lib/lanes.ts
    - scanner: typescript
      file: src/features/milestones/web/lib/use-lane-mode.ts
      symbol: useLaneMode
    - scanner: typescript
      file: src/features/milestones/web/lib/use-milestone-lanes.ts
      symbol: useMilestoneLanes
    - scanner: react
      file: src/features/tasks/web/components/Board.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/Board.tsx
      symbol: Board
    - scanner: react
      file: src/features/tasks/web/components/BoardColumn.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/BoardColumn.tsx
    - scanner: react
      file: src/features/tasks/web/components/BoardLoadingSkeleton.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/BoardLoadingSkeleton.tsx
      symbol: BoardLoadingSkeleton
    - scanner: react
      file: src/features/tasks/web/components/ColumnQuickAdd.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/ColumnQuickAdd.tsx
      symbol: ColumnQuickAdd
    - scanner: react
      file: src/features/tasks/web/components/TaskCard.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskCard.tsx
      symbol: TaskCard
    - scanner: react
      file: src/features/tasks/web/components/TaskColumn.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskColumn.tsx
      symbol: TaskColumn
  color: orange
  icon: board
description: Drag-and-drop board with status columns and milestone lanes
---

The Board layout of the Tasks page: a column per status and optional milestone lanes. People drag one card or a selection to another column, lane or position, and add a task directly in a column. A move to the final status asks first when acceptance criteria are unchecked. Cards show type, priority, open questions and an acceptance-criteria progress ring. The page filters the tasks; the board only shows and moves them. The workspace board uses the same columns and cards without moves.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/web/components/Board.tsx](../../../../../../../../src/features/tasks/web/components/Board.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Moves and reorders tasks | In-process call |
| [src/features/tasks/web/components/TaskCard.tsx](../../../../../../../../src/features/tasks/web/components/TaskCard.tsx) | [src/features/tasks/web/components/TaskLink.tsx](../../../../../../../../src/features/tasks/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/features/tasks/web/components/TaskCard.tsx](../../../../../../../../src/features/tasks/web/components/TaskCard.tsx) | [src/features/tasks/web/components/SubtaskTree.tsx](../../../../../../../../src/features/tasks/web/components/SubtaskTree.tsx) | Nests subtasks | In-process call |
| [src/features/tasks/web/components/TaskCard.tsx](../../../../../../../../src/features/tasks/web/components/TaskCard.tsx) | [src/features/overview/web/components/PriorityBars.tsx](../../../../../../../../src/features/overview/web/components/PriorityBars.tsx) | Shows task marks | In-process call |
| [src/features/tasks/web/components/Board.tsx](../../../../../../../../src/features/tasks/web/components/Board.tsx) | [src/features/tasks/domain/task-completion.ts](../../../../../../../../src/features/tasks/domain/task-completion.ts) | Checks open criteria | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/milestones/web/components/MilestoneLanes.tsx](../../../../../../../../src/features/milestones/web/components/MilestoneLanes.tsx) | [src/features/workspaces/web/components/WorkspaceBoard.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceBoard.tsx) | Invokes supplied callbacks: projectOf, renderColumns | react |
