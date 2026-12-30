---
type: C4 Component
title: Task marks
status: stable
tags:
  - web
  - controls
groma:
  id: task-marks
  parent: web-ui
  code:
    - scanner: react
      file: src/features/milestones/web/components/MilestoneProgress.tsx
    - scanner: typescript
      file: src/features/milestones/web/components/MilestoneProgress.tsx
      symbol: MilestoneProgress
    - scanner: react
      file: src/features/overview/web/components/PriorityBars.tsx
    - scanner: typescript
      file: src/features/overview/web/components/PriorityBars.tsx
      symbol: PriorityBars
    - scanner: react
      file: src/features/tasks/web/components/AcceptanceCriteriaProgress.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/AcceptanceCriteriaProgress.tsx
    - scanner: react
      file: src/features/tasks/web/components/OpenQuestionsMark.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/OpenQuestionsMark.tsx
    - scanner: react
      file: src/features/tasks/web/components/StatusMark.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/StatusMark.tsx
      symbol: StatusMark
    - scanner: react
      file: src/features/tasks/web/components/TaskBranch.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskBranch.tsx
      symbol: TaskBranch
    - scanner: react
      file: src/features/tasks/web/components/TaskLastChange.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskLastChange.tsx
      symbol: TaskLastChange
    - scanner: react
      file: src/features/tasks/web/components/TaskTags.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskTags.tsx
      symbol: TaskTags
    - scanner: react
      file: src/shared/web/components/ProjectMark.tsx
    - scanner: typescript
      file: src/shared/web/components/ProjectMark.tsx
    - scanner: react
      file: src/shared/web/components/StoredDate.tsx
    - scanner: typescript
      file: src/shared/web/components/StoredDate.tsx
      symbol: StoredDate
    - scanner: typescript
      file: src/shared/web/utils/date-display.ts
  color: pink
  icon: tag
description: Small marks for status, priority, progress, dates and projects
---

Lists, cards, panels and search results show a task's status, priority, labels, branch, open questions, checklist progress and last change with the same small marks. It also has the coloured project mark and task prefix, the milestone progress bar and dates in the project's date format.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/web/components/AcceptanceCriteriaProgress.tsx](../../../../../../../../src/features/tasks/web/components/AcceptanceCriteriaProgress.tsx) | [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | Counts checked criteria | Shared code |
