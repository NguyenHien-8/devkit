---
type: C4 Component
title: Task identity
status: stable
tags:
  - tasks
groma:
  id: task-identity
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/decisions/domain/decision-id.ts
    - scanner: typescript
      file: src/features/documents/domain/document-id.ts
    - scanner: typescript
      file: src/features/records/domain/duplicate-detection.ts
    - scanner: typescript
      file: src/features/settings/domain/prefix-config.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-id.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-identity-index.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-path.ts
    - scanner: typescript
      file: src/features/tasks/services/duplicate-task-repair.ts
    - scanner: typescript
      file: src/infrastructure/storage/record-ids.ts
    - scanner: typescript
      file: src/shared/entity-id.ts
  color: red
  icon: identity
description: Parses, allocates and resolves IDs, and fails closed on ambiguity
---

Owns ID prefixes and numbering for tasks, subtasks, drafts, docs, decisions and milestones, maps IDs to files, and resolves an ID against the working copy and other branches. Before it gives out a new number it checks the files, every branch and the linked worktrees under a lock, so parallel agents do not get the same ID. When two files claim one identity it refuses to guess and names both files. `devkit doctor` uses the duplicate detection and repair here to preview and fix duplicate task IDs.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/storage/record-ids.ts](../../../../../../../../src/infrastructure/storage/record-ids.ts) | [src/infrastructure/git/record-reader.ts](../../../../../../../../src/infrastructure/git/record-reader.ts) | Finds IDs on branches | In-process call |
| [src/infrastructure/storage/record-ids.ts](../../../../../../../../src/infrastructure/storage/record-ids.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Finds IDs in files | In-process call |
| [src/features/tasks/services/duplicate-task-repair.ts](../../../../../../../../src/features/tasks/services/duplicate-task-repair.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Reads tasks to compare | In-process call |
