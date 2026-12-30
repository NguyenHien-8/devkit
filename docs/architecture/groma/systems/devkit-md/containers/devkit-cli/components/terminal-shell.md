---
type: C4 Component
title: Terminal app
status: stable
tags:
  - tui
groma:
  id: terminal-shell
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/tui/app-shell.ts
    - scanner: typescript
      file: src/app/tui/top-nav.ts
    - scanner: typescript
      file: src/app/tui/unified-view.ts
    - scanner: typescript
      file: src/features/workspaces/tui/superproject-overview-tui.ts
      symbol: runSuperprojectOverviewTui
    - scanner: typescript
      file: src/features/workspaces/tui/superproject-session.ts
    - scanner: typescript
      file: src/shared/tui/components/splash-popup.ts
    - scanner: typescript
      file: src/shared/tui/views/view-types.ts
  technology: neo-neo-bblessed
  color: yellow
  icon: terminal
description: Full-screen terminal app with nine tabs and a project switcher
---

`devkit`, `devkit board`, `devkit task list`, `devkit draft list` and `devkit statistics` open the same screen on their own tab: Overview, Kanban, Tasks, Milestones, Drafts, Docs, Decisions, Statistics or Settings. It draws the tab bar with counts, switches tabs with Tab and the number keys, and offers a command palette, a help popup and a quick start guide. It loads the tasks through Core, keeps them fresh with the watchers and shares the filters between the board and the task list. In a workspace it switches between projects, and asks for one when a tab can only show a single project.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/infrastructure/cache/task-watcher.ts](../../../../../../../../src/infrastructure/cache/task-watcher.ts) | Watches for task changes | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Loads project data | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | Finds workspace projects | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/overview/tui/overview-view.ts](../../../../../../../../src/features/overview/tui/overview-view.ts) | Shows the Overview tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | Shows the Kanban tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | Shows the Tasks tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/milestones/tui/milestones-view.ts](../../../../../../../../src/features/milestones/tui/milestones-view.ts) | Shows the Milestones tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/drafts/tui/drafts-view.ts](../../../../../../../../src/features/drafts/tui/drafts-view.ts) | Shows the Drafts tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/documents/tui/docs-view.ts](../../../../../../../../src/features/documents/tui/docs-view.ts) | Shows the Docs tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/decisions/tui/decisions-view.ts](../../../../../../../../src/features/decisions/tui/decisions-view.ts) | Shows the Decisions tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/statistics/tui/statistics-tui.ts](../../../../../../../../src/features/statistics/tui/statistics-tui.ts) | Shows the Statistics tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/settings/tui/settings-view.ts](../../../../../../../../src/features/settings/tui/settings-view.ts) | Shows the Settings tab | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/features/workspaces/tui/workspace-board-view.ts](../../../../../../../../src/features/workspaces/tui/workspace-board-view.ts) | Shows the workspace board | In-process call |
| [src/shared/tui/components/splash-popup.ts](../../../../../../../../src/shared/tui/components/splash-popup.ts) | [src/features/agent-instructions/cli/instructions.ts](../../../../../../../../src/features/agent-instructions/cli/instructions.ts) | Shows the start guide | In-process call |
| [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | [src/shared/tui/tui.ts](../../../../../../../../src/shared/tui/tui.ts) | Creates the screen | In-process call |
