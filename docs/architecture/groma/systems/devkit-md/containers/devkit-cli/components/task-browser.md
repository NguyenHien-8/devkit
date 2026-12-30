---
type: C4 Component
title: Task browser
status: stable
tags:
  - tui
groma:
  id: task-browser
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/tasks/tui/question-decision.ts
      symbol: openQuestionDecision
    - scanner: typescript
      file: src/features/tasks/tui/task-comment.ts
      symbol: addTaskComment
    - scanner: typescript
      file: src/features/tasks/tui/task-outline.ts
    - scanner: typescript
      file: src/features/tasks/tui/task-questions.ts
      symbol: editTaskQuestions
    - scanner: typescript
      file: src/features/tasks/tui/task-viewer-with-search.ts
  technology: neo-neo-bblessed
  color: yellow
  icon: search
description: Searchable task list and detail pane in the terminal
---

The Tasks tab, which `devkit task list` and `devkit task view` open directly: a filterable, searchable list beside a detail pane that shows acceptance criteria, dependencies, readiness and questions. Pressing edit opens the task file in the developer's editor through the core. From here people can also add a comment, answer a question, turn an answer into a decision and walk through parent tasks and subtasks.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Loads and edits tasks | In-process call |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/shared/tui/components/generic-list.ts](../../../../../../../../src/shared/tui/components/generic-list.ts) | Renders task lists | In-process call |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/features/tasks/domain/task-search.ts](../../../../../../../../src/features/tasks/domain/task-search.ts) | Searches and filters tasks | In-process call |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | Reports selection and filters | Callback |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | Loads task details | In-process call |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | Opens the task form | In-process call |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/features/tasks/tui/task-flow.ts](../../../../../../../../src/features/tasks/tui/task-flow.ts) | Opens dependency steps | In-process call |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/features/tasks/tui/task-architecture.ts](../../../../../../../../src/features/tasks/tui/task-architecture.ts) | Opens touched map parts | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/app/tui/app-shell.ts](../../../../../../../../src/app/tui/app-shell.ts) | Invokes supplied callbacks: onFilterChange, onQuit, onTaskChange, subscribeUpdates | typescript |
| [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | [src/features/tasks/tui/board.ts](../../../../../../../../src/features/tasks/tui/board.ts) | Invokes supplied callback: onDismiss | typescript |
