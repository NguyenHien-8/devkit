---
type: C4 Component
title: Overview page
status: stable
tags:
  - web
  - pages
groma:
  id: overview-page
  parent: web-ui
  code:
    - scanner: react
      file: src/features/overview/web/components/DomainRollupCard.tsx
    - scanner: typescript
      file: src/features/overview/web/components/DomainRollupCard.tsx
      symbol: DomainRollupCard
    - scanner: react
      file: src/features/overview/web/components/EmptyProjectBanner.tsx
    - scanner: typescript
      file: src/features/overview/web/components/EmptyProjectBanner.tsx
      symbol: EmptyProjectBanner
    - scanner: react
      file: src/features/overview/web/components/OverviewPrimitives.tsx
    - scanner: typescript
      file: src/features/overview/web/components/OverviewPrimitives.tsx
    - scanner: react
      file: src/features/overview/web/components/ProjectOverview.tsx
    - scanner: typescript
      file: src/features/overview/web/components/ProjectOverview.tsx
      symbol: ProjectOverview
    - scanner: react
      file: src/features/workspaces/web/components/WorkspaceOverview.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/WorkspaceOverview.tsx
      symbol: WorkspaceOverview
  color: orange
  icon: dashboard
description: Start page for one project or a whole workspace
---

Shows what waits for a person first: open questions, proposed decisions and drafts. Below it are the tasks in progress, up next and recently completed. For a workspace it collects the same from every project and adds a card per project with its branch and task counts. The lists come from the shared project overview code. Tasks and proposed decisions open over the page.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Requests a data refresh | React props |
| [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Loads the project's records | In-process call |
| [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | [src/features/tasks/web/components/TaskLink.tsx](../../../../../../../../src/features/tasks/web/components/TaskLink.tsx) | Opens a task | In-process call |
| [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | [src/features/decisions/web/components/DecisionReviewDrawer.tsx](../../../../../../../../src/features/decisions/web/components/DecisionReviewDrawer.tsx) | Opens proposed decisions | In-process call |
| [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | [src/features/tasks/web/components/CleanupModal.tsx](../../../../../../../../src/features/tasks/web/components/CleanupModal.tsx) | Opens the cleanup dialog | In-process call |
| [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | [src/features/overview/domain/overview.ts](../../../../../../../../src/features/overview/domain/overview.ts) | Computes the summary | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Invokes supplied callback: onRefreshData | react |
