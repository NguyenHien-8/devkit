---
type: C4 Component
title: Task lifecycle
status: stable
tags:
  - tasks
groma:
  id: task-lifecycle
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/tasks/domain/task-completion.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-lifecycle.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-questions.ts
    - scanner: typescript
      file: src/features/tasks/domain/workflow-history.ts
    - scanner: typescript
      file: src/features/tasks/services/board-moves.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-errors.ts
    - scanner: typescript
      file: src/features/tasks/services/task-update.ts
    - scanner: typescript
      file: src/features/tasks/types/tasks.ts
  color: red
  icon: history
description: Decides what a task allows and records its workflow history
---

Every interface asks this part which actions a task allows: archived tasks, copies on another branch and tasks on an exported site are read-only. It checks the fields the browser sends for new and changed tasks, and stops a move to the final status while acceptance criteria are unchecked, unless the person confirms it. It also works out whether a task's questions are open, answered or already turned into a decision. Core uses it to write one history entry for each command that changes the status or the checkboxes.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/domain/task-completion.ts](../../../../../../../../src/features/tasks/domain/task-completion.ts) | [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | Counts checked criteria | In-process call |
| [src/features/tasks/domain/task-lifecycle.ts](../../../../../../../../src/features/tasks/domain/task-lifecycle.ts) | [src/features/decisions/domain/decision-source-question.ts](../../../../../../../../src/features/decisions/domain/decision-source-question.ts) | Matches answers to decisions | In-process call |
