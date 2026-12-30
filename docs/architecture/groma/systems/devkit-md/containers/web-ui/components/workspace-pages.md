---
type: C4 Component
title: Workspace pages
status: stable
tags:
  - web
  - pages
groma:
  id: workspace-pages
  parent: web-ui
  code:
    - scanner: react
      file: src/features/workspaces/web/components/SuperprojectTasksView.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/SuperprojectTasksView.tsx
      symbol: SuperprojectTasksView
    - scanner: react
      file: src/features/workspaces/web/components/WorkspaceBoard.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/WorkspaceBoard.tsx
      symbol: WorkspaceBoard
    - scanner: react
      file: src/features/workspaces/web/components/WorkspaceMilestones.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/WorkspaceMilestones.tsx
      symbol: WorkspaceMilestones
    - scanner: react
      file: src/features/workspaces/web/components/WorkspaceNavigation.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/WorkspaceNavigation.tsx
      symbol: WorkspaceNavigation
    - scanner: react
      file: src/features/workspaces/web/components/WorkspacePage.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/WorkspacePage.tsx
      symbol: WorkspacePage
    - scanner: react
      file: src/features/workspaces/web/components/WorkspaceRecords.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/WorkspaceRecords.tsx
      symbol: WorkspaceRecords
    - scanner: react
      file: src/features/workspaces/web/contexts/WorkspaceContext.tsx
    - scanner: typescript
      file: src/features/workspaces/web/contexts/WorkspaceContext.tsx
    - scanner: typescript
      file: src/features/workspaces/web/lib/workspace-overview.ts
    - scanner: typescript
      file: src/features/workspaces/web/lib/workspace.ts
  color: orange
  icon: folder
description: Pages that show all projects of a workspace together
---

When the server runs at a workspace root, the browser opens these pages first. They keep the list of projects current, hold a live connection for each project and show the project tree in the sidebar. All tasks shows the tasks of every project as a list, a read-only board or a flow. The documents and decisions of the workspace itself have their pages here too. A task opens in its own project. A project that has projects of its own gets the same pages.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/workspaces/web/components/WorkspacePage.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspacePage.tsx) | [src/features/workspaces/web/components/WorkspaceOverview.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceOverview.tsx) | Shows the workspace Overview | In-process call |
| [src/features/workspaces/web/components/SuperprojectTasksView.tsx](../../../../../../../../src/features/workspaces/web/components/SuperprojectTasksView.tsx) | [src/features/tasks/web/components/TaskFlowView.tsx](../../../../../../../../src/features/tasks/web/components/TaskFlowView.tsx) | Shows the Flow layout | In-process call |
| [src/features/workspaces/web/components/WorkspaceRecords.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceRecords.tsx) | [src/features/documents/web/components/DocumentationIndex.tsx](../../../../../../../../src/features/documents/web/components/DocumentationIndex.tsx) | Shows workspace documents | In-process call |
| [src/features/workspaces/web/components/WorkspaceRecords.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceRecords.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Loads workspace records | In-process call |
| [src/features/workspaces/web/components/SuperprojectTasksView.tsx](../../../../../../../../src/features/workspaces/web/components/SuperprojectTasksView.tsx) | [src/features/tasks/web/components/TaskMotion.tsx](../../../../../../../../src/features/tasks/web/components/TaskMotion.tsx) | Animates workspace task changes | React |
| [src/features/workspaces/web/components/WorkspacePage.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspacePage.tsx) | [src/features/workspaces/web/components/WorkspaceMilestones.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceMilestones.tsx) | Shows milestones across projects | React |
