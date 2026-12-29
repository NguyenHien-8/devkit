---
type: C4 Component
title: Task composer
status: stable
groma:
  id: task-composer
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/tasks/tui/task-composer.ts
    - scanner: typescript
      file: src/shared/tui/components/composer-input.ts
  technology: neo-neo-bblessed
description: Form for a new task or draft in the terminal app
---

A keyboard-driven form for a new task or draft: title, description, due date, status, type and priority. The board, the task list, the Overview and the Drafts tab open it without leaving the screen. Choices come from the project config, and the input is checked before the core writes anything.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | [src/features/tasks/domain/task-type-config.ts](../../../../../../../../src/features/tasks/domain/task-type-config.ts) | Reads field choices | In-process call |
| [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | Uses shared popups | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | Invokes supplied callback: persist | typescript |
| [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | [src/features/drafts/tui/drafts-view.ts](../../../../../../../../src/features/drafts/tui/drafts-view.ts) | Invokes supplied callback: persist | typescript |
| [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | [src/features/overview/tui/overview-view.ts](../../../../../../../../src/features/overview/tui/overview-view.ts) | Invokes supplied callback: persist | typescript |
