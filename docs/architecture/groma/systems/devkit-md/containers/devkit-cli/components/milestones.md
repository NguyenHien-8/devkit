---
type: C4 Component
title: Milestones
status: stable
tags:
  - tasks
groma:
  id: milestones
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/milestones/cli/milestone-list.ts
      symbol: runMilestoneList
    - scanner: typescript
      file: src/features/milestones/domain/milestone-filter.ts
    - scanner: typescript
      file: src/features/milestones/domain/milestone-lanes.ts
    - scanner: typescript
      file: src/features/milestones/domain/milestone-lifecycle.ts
    - scanner: typescript
      file: src/features/milestones/domain/milestone-links.ts
    - scanner: typescript
      file: src/features/milestones/domain/milestone-projects.ts
    - scanner: typescript
      file: src/features/workspaces/domain/workspace-milestone-filter.ts
    - scanner: typescript
      file: src/features/workspaces/domain/workspace-milestone-lanes.ts
    - scanner: typescript
      file: src/features/milestones/services/milestones.ts
    - scanner: typescript
      file: src/features/milestones/services/milestone-progress.ts
    - scanner: typescript
      file: src/features/milestones/types/milestones.ts
    - scanner: typescript
      file: src/features/milestones/cli/milestone.ts
      symbol: registerMilestoneCommands
  color: red
  icon: flag
description: Owner-local Roadmaps, Milestones and Specifications connect Task execution to reviewed requirements. Dependency changes propagate through planning evidence and linked Task recovery. Workspace links retain their own scope.
---

The CLI, terminal and web server use the same operations to add, rename, archive, restore, remove and delete milestones. These operations can update, clear or reassign links from tasks. The grouping helpers resolve names, IDs and aliases for milestone lanes and filters.

A workspace milestone can be linked to one milestone in each project. The links are stored only at the workspace, so a project does not know about them. `devkit milestone list`, the `-m` filter of `task list` and `task flow`, and the statistics of a workspace count the tasks of a milestone together with those of its linked milestones.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/milestones/services/milestone-progress.ts](../../../../../../../../src/features/milestones/services/milestone-progress.ts) | [src/features/workspaces/services/superproject-queries.ts](../../../../../../../../src/features/workspaces/services/superproject-queries.ts) | Reads every project's records | In-process call |
| [src/features/milestones/domain/milestone-links.ts](../../../../../../../../src/features/milestones/domain/milestone-links.ts) | [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | Finds linked projects | In-process call |
| [src/features/milestones/services/milestones.ts](../../../../../../../../src/features/milestones/services/milestones.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Renames and archives milestones | In-process call |
| [src/features/milestones/cli/milestone.ts](../../../../../../../../src/features/milestones/cli/milestone.ts) | [src/features/milestones/services/milestones.ts](../../../../../../../../src/features/milestones/services/milestones.ts) | Manages milestones | devkit milestone |
