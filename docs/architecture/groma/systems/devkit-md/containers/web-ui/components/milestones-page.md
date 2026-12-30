---
type: C4 Component
title: Milestones page
status: stable
tags:
  - web
  - pages
groma:
  id: milestones-page
  parent: web-ui
  code:
    - scanner: react
      file: src/features/milestones/web/components/MilestoneDialog.tsx
    - scanner: typescript
      file: src/features/milestones/web/components/MilestoneDialog.tsx
    - scanner: react
      file: src/features/milestones/web/components/MilestoneGroups.tsx
    - scanner: typescript
      file: src/features/milestones/web/components/MilestoneGroups.tsx
    - scanner: react
      file: src/features/milestones/web/components/MilestonesPage.tsx
    - scanner: typescript
      file: src/features/milestones/web/components/MilestonesPage.tsx
      symbol: MilestonesPage
    - scanner: react
      file: src/features/milestones/web/components/MilestoneTaskRow.tsx
    - scanner: typescript
      file: src/features/milestones/web/components/MilestoneTaskRow.tsx
      symbol: MilestoneTaskRow
    - scanner: react
      file: src/features/milestones/web/hooks/useMilestoneActions.tsx
    - scanner: typescript
      file: src/features/milestones/web/hooks/useMilestoneActions.tsx
    - scanner: typescript
      file: src/features/milestones/web/utils/milestones.ts
    - scanner: typescript
      file: src/features/workspaces/web/lib/use-workspace-milestones.ts
      symbol: useWorkspaceMilestones
    - scanner: typescript
      file: src/features/workspaces/web/lib/workspace-milestones.ts
  color: orange
  icon: flag
description: Plan milestones and move tasks between them
---

Lists active, completed and archived milestones with their due date, progress and tasks. People create, edit, archive, restore and remove milestones here and drag tasks from one milestone to another. Each milestone links to its tasks on the Tasks page.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/milestones/web/components/MilestonesPage.tsx](../../../../../../../../src/features/milestones/web/components/MilestonesPage.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Manages milestones | In-process call |
| [src/features/milestones/web/components/MilestonesPage.tsx](../../../../../../../../src/features/milestones/web/components/MilestonesPage.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Requests a data refresh | React props |
| [src/features/milestones/web/components/MilestoneTaskRow.tsx](../../../../../../../../src/features/milestones/web/components/MilestoneTaskRow.tsx) | [src/features/tasks/web/components/TaskLink.tsx](../../../../../../../../src/features/tasks/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/features/milestones/web/components/MilestoneDialog.tsx](../../../../../../../../src/features/milestones/web/components/MilestoneDialog.tsx) | [src/shared/web/components/Modal.tsx](../../../../../../../../src/shared/web/components/Modal.tsx) | Opens the milestone form | In-process call |
| [src/features/milestones/web/utils/milestones.ts](../../../../../../../../src/features/milestones/web/utils/milestones.ts) | [src/features/milestones/domain/milestone-lifecycle.ts](../../../../../../../../src/features/milestones/domain/milestone-lifecycle.ts) | Groups tasks by milestone | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/milestones/web/components/MilestonesPage.tsx](../../../../../../../../src/features/milestones/web/components/MilestonesPage.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Invokes supplied callback: onRefreshData | react |
