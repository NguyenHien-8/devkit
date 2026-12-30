---
type: C4 Component
title: Terminal workspace views
status: stable
tags:
  - tui
groma:
  id: terminal-workspace
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/workspaces/tui/superproject-tui.ts
    - scanner: typescript
      file: src/features/workspaces/tui/workspace-board-cards.ts
    - scanner: typescript
      file: src/features/workspaces/tui/workspace-board-columns.ts
    - scanner: typescript
      file: src/features/workspaces/tui/workspace-board-view.ts
      symbol: mountWorkspaceBoardTab
  technology: neo-neo-bblessed
  color: yellow
  icon: folder
description: Task list, search and board across all projects of a workspace
---

At a workspace root, `devkit task list` and `devkit search` open lists with the records of every project and a project filter. The Kanban tab of a workspace shows the tasks of all projects in shared columns, grouped by project. These views only read; opening a task switches to its own project, where it can be changed. They refresh when files or branches of a project change.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/workspaces/tui/superproject-tui.ts](../../../../../../../../src/features/workspaces/tui/superproject-tui.ts) | [src/features/workspaces/services/superproject-queries.ts](../../../../../../../../src/features/workspaces/services/superproject-queries.ts) | Reads every project's records | In-process call |
| [src/features/workspaces/tui/superproject-tui.ts](../../../../../../../../src/features/workspaces/tui/superproject-tui.ts) | [src/features/workspaces/services/workspace-watch.ts](../../../../../../../../src/features/workspaces/services/workspace-watch.ts) | Watches all projects | In-process call |
| [src/features/workspaces/tui/workspace-board-view.ts](../../../../../../../../src/features/workspaces/tui/workspace-board-view.ts) | [src/features/workspaces/domain/workspace-board.ts](../../../../../../../../src/features/workspaces/domain/workspace-board.ts) | Builds shared columns | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/workspaces/tui/workspace-board-view.ts](../../../../../../../../src/features/workspaces/tui/workspace-board-view.ts) | [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | Invokes supplied callback: onMilestoneModeChange | typescript |
