---
type: C4 Component
title: Workspaces
status: stable
tags:
  - workspaces
groma:
  id: workspaces
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/workspaces/cli/workspace.ts
    - scanner: typescript
      file: src/features/workspaces/domain/subproject-tree.ts
    - scanner: typescript
      file: src/features/workspaces/domain/workspace-board.ts
    - scanner: typescript
      file: src/features/workspaces/services/workspace.ts
    - scanner: typescript
      file: src/infrastructure/storage/workspace.ts
  color: pink
  icon: folder
description: Finds the projects of a workspace and their tree
---

A workspace uses one project list for the CLI, terminal, browser and combined architecture map. Local projects mount folders directly. External workspaces mount stable project data directories and bind each to a separate Git checkout. The checkout supplies scanner inputs and revision evidence while the data directory owns records and OKF. Detaching a project retains its data. Relocation changes its source binding and preserves its key. Shared records remain at the workspace root. Workspace summaries combine task counts and status columns across projects.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Reads project settings | In-process call |
| [src/features/workspaces/services/workspace.ts](../../../../../../../../src/features/workspaces/services/workspace.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Loads each project's tasks | In-process call |
