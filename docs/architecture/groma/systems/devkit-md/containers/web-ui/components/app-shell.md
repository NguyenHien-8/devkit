---
type: C4 Component
title: App shell
status: stable
tags:
  - web
  - navigation
groma:
  id: app-shell
  parent: web-ui
  code:
    - scanner: react
      file: src/app/web/App.tsx
    - scanner: typescript
      file: src/app/web/App.tsx
      symbol: App
    - scanner: react
      file: src/app/web/components/BrowserFrame.tsx
    - scanner: typescript
      file: src/app/web/components/BrowserFrame.tsx
      symbol: BrowserFrame
    - scanner: react
      file: src/app/web/components/ErrorBoundary.tsx
    - scanner: typescript
      file: src/app/web/components/ErrorBoundary.tsx
      symbol: ErrorBoundary
    - scanner: react
      file: src/app/web/components/Layout.tsx
    - scanner: typescript
      file: src/app/web/components/Layout.tsx
      symbol: Layout
    - scanner: react
      file: src/app/web/components/SideNavigation.tsx
    - scanner: typescript
      file: src/app/web/components/SideNavigation.tsx
      symbol: SideNavigation
    - scanner: typescript
      file: src/app/web/hooks/useBrowserConnection.ts
      symbol: useBrowserConnection
    - scanner: typescript
      file: src/app/web/lib/app-pages.ts
    - scanner: react
      file: src/app/web/main.tsx
    - scanner: typescript
      file: src/app/web/main.tsx
    - scanner: react
      file: src/features/overview/web/components/HealthIndicator.tsx
    - scanner: typescript
      file: src/features/overview/web/components/HealthIndicator.tsx
      symbol: HealthIndicator
    - scanner: react
      file: src/features/tasks/web/components/BranchIndexingIndicator.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/BranchIndexingIndicator.tsx
      symbol: BranchIndexingIndicator
    - scanner: react
      file: src/features/tasks/web/components/DuplicateIdRepairModal.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/DuplicateIdRepairModal.tsx
      symbol: DuplicateIdRepairModal
    - scanner: react
      file: src/features/tasks/web/components/DuplicateIdWarning.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/DuplicateIdWarning.tsx
      symbol: DuplicateIdWarning
    - scanner: react
      file: src/features/tasks/web/hooks/useDependencyCleanupNotice.tsx
    - scanner: typescript
      file: src/features/tasks/web/hooks/useDependencyCleanupNotice.tsx
    - scanner: react
      file: src/shared/web/components/BrandMark.tsx
    - scanner: typescript
      file: src/shared/web/components/BrandMark.tsx
      symbol: BrandMark
    - scanner: react
      file: src/shared/web/components/LoadingSpinner.tsx
    - scanner: typescript
      file: src/shared/web/components/LoadingSpinner.tsx
    - scanner: react
      file: src/shared/web/components/PageHeader.tsx
    - scanner: typescript
      file: src/shared/web/components/PageHeader.tsx
    - scanner: react
      file: src/shared/web/components/ThemeToggle.tsx
    - scanner: typescript
      file: src/shared/web/components/ThemeToggle.tsx
      symbol: ThemeToggle
    - scanner: react
      file: src/shared/web/contexts/ProjectContext.tsx
    - scanner: typescript
      file: src/shared/web/contexts/ProjectContext.tsx
    - scanner: react
      file: src/shared/web/contexts/ThemeContext.tsx
    - scanner: typescript
      file: src/shared/web/contexts/ThemeContext.tsx
    - scanner: typescript
      file: src/shared/web/utils/reconcile.ts
    - scanner: typescript
      file: src/shared/web/utils/version.ts
      symbol: getWebVersion
  color: blue
  icon: browser
description: Routing, live updates and the frame around every page of the web UI
---

Starts the React app and picks the project or workspace pages from the address. In a project it routes between Overview, Tasks, Milestones, Drafts, Docs, Decisions, Architecture, Statistics and Settings, loads the data and hands it to the pages. It listens on a WebSocket for tasks-updated, milestones-updated and config-updated and refreshes the data in place. The frame holds the sidebar, the page header and the theme switch, and shows a lost connection, branches still being read and duplicate IDs.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Loads tasks and config | In-process call |
| [src/shared/web/utils/version.ts](../../../../../../../../src/shared/web/utils/version.ts) | [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | Reads the server version | HTTP |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | Shows the Overview page | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | Shows the Tasks page | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/tasks/web/components/TaskSession.tsx](../../../../../../../../src/features/tasks/web/components/TaskSession.tsx) | Shows the open task | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/milestones/web/components/MilestonesPage.tsx](../../../../../../../../src/features/milestones/web/components/MilestonesPage.tsx) | Shows the Milestones page | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/documents/web/components/DocumentationIndex.tsx](../../../../../../../../src/features/documents/web/components/DocumentationIndex.tsx) | Shows docs and decisions | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/architecture/web/components/ArchitecturePage.tsx](../../../../../../../../src/features/architecture/web/components/ArchitecturePage.tsx) | Shows the Architecture page | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/statistics/web/components/Statistics.tsx](../../../../../../../../src/features/statistics/web/components/Statistics.tsx) | Shows the Statistics page | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/settings/web/components/Settings.tsx](../../../../../../../../src/features/settings/web/components/Settings.tsx) | Shows the Settings page | In-process call |
| [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | [src/features/tasks/web/lib/task-links.ts](../../../../../../../../src/features/tasks/web/lib/task-links.ts) | Reads the open record | In-process call |
| [src/app/web/main.tsx](../../../../../../../../src/app/web/main.tsx) | [src/features/workspaces/web/components/WorkspacePage.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspacePage.tsx) | Shows the workspace pages | In-process call |
| [src/app/web/components/SideNavigation.tsx](../../../../../../../../src/app/web/components/SideNavigation.tsx) | [src/features/search/web/components/SearchDialog.tsx](../../../../../../../../src/features/search/web/components/SearchDialog.tsx) | Opens the search | In-process call |
| [src/app/web/components/SideNavigation.tsx](../../../../../../../../src/app/web/components/SideNavigation.tsx) | [src/shared/web/components/LanguageSwitcher.tsx](../../../../../../../../src/shared/web/components/LanguageSwitcher.tsx) | Changes the language | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/web/components/BrowserFrame.tsx](../../../../../../../../src/app/web/components/BrowserFrame.tsx) | [src/features/workspaces/web/components/ProjectsPage.tsx](../../../../../../../../src/features/workspaces/web/components/ProjectsPage.tsx) | Invokes supplied callback: navigation | react |
| [src/app/web/components/BrowserFrame.tsx](../../../../../../../../src/app/web/components/BrowserFrame.tsx) | [src/features/workspaces/web/components/WorkspacePage.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspacePage.tsx) | Invokes supplied callback: navigation | react |
