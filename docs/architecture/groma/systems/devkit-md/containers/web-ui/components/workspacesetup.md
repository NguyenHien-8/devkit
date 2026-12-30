---
type: C4 Component
title: Projects and workspace management
status: stable
tags:
  - web
  - pages
groma:
  id: workspacesetup
  parent: web-ui
  code:
    - scanner: react
      file: src/features/workspaces/web/components/WorkspaceSetup.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/WorkspaceSetup.tsx
      symbol: WorkspaceSetup
    - scanner: react
      file: src/features/workspaces/web/components/ProjectsPage.tsx
    - scanner: typescript
      file: src/features/workspaces/web/components/ProjectsPage.tsx
      symbol: ProjectsPage
    - scanner: typescript
      file: src/features/workspaces/web/lib/management.ts
  color: orange
  icon: settings
---

Projects shares the Browser frame and workspace navigation. It lists active and detached projects by key, filters availability and opens dialogs for workspace selection, local initialization, registration, import, relocation, detachment and restoration. Only checkout selection requests discovery.
