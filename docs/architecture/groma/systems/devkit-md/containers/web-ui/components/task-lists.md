---
type: C4 Component
title: Task lists
status: stable
tags:
  - web
  - pages
groma:
  id: task-lists
  parent: web-ui
  code:
    - scanner: react
      file: src/features/drafts/web/components/DraftsList.tsx
    - scanner: typescript
      file: src/features/drafts/web/components/DraftsList.tsx
      symbol: DraftsList
    - scanner: react
      file: src/features/tasks/web/components/CleanupButton.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/CleanupButton.tsx
      symbol: CleanupButton
    - scanner: react
      file: src/features/tasks/web/components/CleanupModal.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/CleanupModal.tsx
      symbol: CleanupModal
    - scanner: react
      file: src/features/tasks/web/components/TaskFilterPanel.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskFilterPanel.tsx
    - scanner: react
      file: src/features/tasks/web/components/TaskList.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskList.tsx
      symbol: TaskList
    - scanner: react
      file: src/features/tasks/web/components/TasksPage.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TasksPage.tsx
      symbol: TasksPage
    - scanner: react
      file: src/features/tasks/web/components/TaskToolbar.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskToolbar.tsx
    - scanner: typescript
      file: src/features/tasks/web/lib/task-filters.ts
    - scanner: typescript
      file: src/features/tasks/web/lib/task-view.ts
    - scanner: typescript
      file: src/features/tasks/web/hooks/use-task-text-search.ts
      symbol: useTaskTextSearch
  color: orange
  icon: checklist
description: The Tasks page with its filters and list, and the Drafts page
---

The Tasks page keeps its layout, search and filters in the address, so a link shows the same tasks. It filters with the shared task search and hands the result to the list here, the Kanban board or the flow view. The list groups tasks by status, and the Completed and Archived tabs show tasks that left the board. The cleanup dialog moves old finished tasks to Completed. The Drafts page lists drafts, which can be edited, promoted to tasks, restored or deleted.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/web/components/CleanupModal.tsx](../../../../../../../../src/features/tasks/web/components/CleanupModal.tsx) | [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | Reports cleanup results | React props |
| [src/features/tasks/web/components/CleanupModal.tsx](../../../../../../../../src/features/tasks/web/components/CleanupModal.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Moves finished tasks | In-process call |
| [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Loads tasks off the board | In-process call |
| [src/features/tasks/web/components/TaskList.tsx](../../../../../../../../src/features/tasks/web/components/TaskList.tsx) | [src/features/tasks/web/components/TaskLink.tsx](../../../../../../../../src/features/tasks/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/features/drafts/web/components/DraftsList.tsx](../../../../../../../../src/features/drafts/web/components/DraftsList.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Loads and promotes drafts | In-process call |
| [src/features/drafts/web/components/DraftsList.tsx](../../../../../../../../src/features/drafts/web/components/DraftsList.tsx) | [src/features/tasks/web/components/TaskLink.tsx](../../../../../../../../src/features/tasks/web/components/TaskLink.tsx) | Opens a draft | In-process call |
| [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Requests a data refresh | React props |
| [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | [src/features/tasks/web/components/Board.tsx](../../../../../../../../src/features/tasks/web/components/Board.tsx) | Shows the Board layout | In-process call |
| [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | [src/features/tasks/web/components/TaskFlowView.tsx](../../../../../../../../src/features/tasks/web/components/TaskFlowView.tsx) | Shows the Flow layout | In-process call |
| [src/features/tasks/web/components/TaskList.tsx](../../../../../../../../src/features/tasks/web/components/TaskList.tsx) | [src/features/tasks/web/components/SubtaskControls.tsx](../../../../../../../../src/features/tasks/web/components/SubtaskControls.tsx) | Nests subtasks | In-process call |
| [src/features/tasks/web/components/TaskList.tsx](../../../../../../../../src/features/tasks/web/components/TaskList.tsx) | [src/features/tasks/web/components/StatusMark.tsx](../../../../../../../../src/features/tasks/web/components/StatusMark.tsx) | Shows task marks | In-process call |
| [src/features/tasks/web/components/TaskFilterPanel.tsx](../../../../../../../../src/features/tasks/web/components/TaskFilterPanel.tsx) | [src/shared/web/components/ui/SelectPopover.tsx](../../../../../../../../src/shared/web/components/ui/SelectPopover.tsx) | Picks filter values | In-process call |
| [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | [src/features/tasks/domain/task-search.ts](../../../../../../../../src/features/tasks/domain/task-search.ts) | Filters tasks | Shared code |
| [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | [src/features/tasks/web/components/TaskMotion.tsx](../../../../../../../../src/features/tasks/web/components/TaskMotion.tsx) | Animates task status changes | React |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/web/components/CleanupModal.tsx](../../../../../../../../src/features/tasks/web/components/CleanupModal.tsx) | [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | Invokes supplied callbacks: onClose, onSuccess | react |
| [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Invokes supplied callback: onRefreshData | react |
