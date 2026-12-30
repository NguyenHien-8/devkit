---
type: C4 Component
title: Cross-branch loading
status: stable
tags:
  - core
groma:
  id: cross-branch-loading
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/tasks/domain/task-fields.ts
    - scanner: typescript
      file: src/features/tasks/services/task-loader.ts
    - scanner: typescript
      file: src/infrastructure/git/record-reader.ts
    - scanner: typescript
      file: src/infrastructure/storage/record-history.ts
  color: blue
  icon: history
description: Combines the copies of a task from branches, remotes and linked worktrees
---

Lets every interface show work that is still on another branch. It reads the task files that differ on local and remote branches changed within activeBranchDays and in linked worktrees, and follows their history in Git. For each field of a task the newest change wins, so a new status on one branch and a new label on another both show. The combined task is only for reading: a save always goes to the file in the working copy. It is skipped when the project has no Git. When checkActiveBranches is off, only a few saves use it to check other branches: an assignment, a new dependency, a move of a task with dependencies to drafts or back, a replaced decision and an adopted document.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/services/task-loader.ts](../../../../../../../../src/features/tasks/services/task-loader.ts) | [src/infrastructure/git/operations.ts](../../../../../../../../src/infrastructure/git/operations.ts) | Reads other branches | In-process call |
| [src/features/tasks/services/task-loader.ts](../../../../../../../../src/features/tasks/services/task-loader.ts) | [src/infrastructure/markdown/parser.ts](../../../../../../../../src/infrastructure/markdown/parser.ts) | Parses branch copies | In-process call |
