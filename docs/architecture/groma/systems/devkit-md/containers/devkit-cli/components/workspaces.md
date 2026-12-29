---
type: C4 Component
title: Workspaces
status: stable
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
description: Finds the projects of a workspace and their tree
---

A workspace is a folder whose config lists other projects, and a listed project can have projects of its own. This part reads that tree, gives each project a key for `--project`, and reports folders that are missing or form a cycle. `devkit workspace list`, `add` and `remove` manage the list. It also counts each project's open tasks and joins the projects' different statuses into the columns of one shared board.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Reads project settings | In-process call |
| [src/features/workspaces/services/workspace.ts](../../../../../../../../src/features/workspaces/services/workspace.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Loads each project's tasks | In-process call |
