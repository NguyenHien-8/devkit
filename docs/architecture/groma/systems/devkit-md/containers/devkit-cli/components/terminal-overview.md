---
type: C4 Component
title: Terminal overview
status: stable
tags:
  - tui
groma:
  id: terminal-overview
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/overview/tui/overview-row.ts
    - scanner: typescript
      file: src/features/overview/tui/overview-view.ts
      symbol: mountOverviewTab
    - scanner: typescript
      file: src/features/workspaces/tui/superproject-overview-model.ts
  technology: neo-neo-bblessed
  color: yellow
  icon: dashboard
description: Overview tab of the terminal app, for a project or a whole workspace
---

For one project it shows what waits for a person, the tasks in progress, up next and recently completed, and can create a task. For a workspace it shows the same waiting list across all projects and the project tree with open task counts, and people can add or remove a project. The workspace view updates while it stays open. In a pipe the workspace summary is printed as text.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/overview/tui/overview-view.ts](../../../../../../../../src/features/overview/tui/overview-view.ts) | [src/features/overview/domain/overview.ts](../../../../../../../../src/features/overview/domain/overview.ts) | Computes the summary | In-process call |
| [src/features/overview/tui/overview-view.ts](../../../../../../../../src/features/overview/tui/overview-view.ts) | [src/features/workspaces/services/workspace-watch.ts](../../../../../../../../src/features/workspaces/services/workspace-watch.ts) | Watches workspace projects | In-process call |
| [src/features/overview/tui/overview-view.ts](../../../../../../../../src/features/overview/tui/overview-view.ts) | [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | Opens the task form | In-process call |
| [src/features/workspaces/tui/superproject-overview-model.ts](../../../../../../../../src/features/workspaces/tui/superproject-overview-model.ts) | [src/features/workspaces/services/workspace.ts](../../../../../../../../src/features/workspaces/services/workspace.ts) | Summarizes each project | In-process call |
