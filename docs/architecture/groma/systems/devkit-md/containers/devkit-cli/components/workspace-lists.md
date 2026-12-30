---
type: C4 Component
title: Workspace lists
status: stable
tags:
  - workspaces
groma:
  id: workspace-lists
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/workspaces/cli/subproject-read.ts
    - scanner: typescript
      file: src/features/workspaces/services/superproject-queries.ts
  color: pink
  icon: table
description: Runs lists and searches over all projects of a workspace
---

At a workspace root, the list, search and view commands for tasks, drafts, documents and decisions read every project. Each project checks the filters itself, and the rows are merged into one list. Every row starts with the name `--project` accepts for its project. An ID without a project is looked up in all of them, and when several have it the command names those projects instead of guessing. The terminal workspace views use the same readers.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/workspaces/services/superproject-queries.ts](../../../../../../../../src/features/workspaces/services/superproject-queries.ts) | [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | Finds workspace projects | In-process call |
| [src/features/workspaces/services/superproject-queries.ts](../../../../../../../../src/features/workspaces/services/superproject-queries.ts) | [src/features/records/services/project-list-queries.ts](../../../../../../../../src/features/records/services/project-list-queries.ts) | Filters each project's records | In-process call |
| [src/features/workspaces/cli/subproject-read.ts](../../../../../../../../src/features/workspaces/cli/subproject-read.ts) | [src/app/cli/json-output.ts](../../../../../../../../src/app/cli/json-output.ts) | Prints merged lists | In-process call |
| [src/features/workspaces/cli/subproject-read.ts](../../../../../../../../src/features/workspaces/cli/subproject-read.ts) | [src/features/workspaces/tui/superproject-tui.ts](../../../../../../../../src/features/workspaces/tui/superproject-tui.ts) | Opens workspace lists | In-process call |
