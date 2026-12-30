---
type: C4 Component
title: Architecture page
status: stable
tags:
  - web
  - pages
groma:
  id: architecture-page
  parent: web-ui
  code:
    - scanner: react
      file: src/features/architecture/web/components/ArchitecturePage.tsx
    - scanner: typescript
      file: src/features/architecture/web/components/ArchitecturePage.tsx
      symbol: ArchitecturePage
    - scanner: typescript
      file: src/features/architecture/web/lib/groma-links.ts
  technology: iframe
  color: orange
  icon: map
description: Shows the project's Groma map inside the web UI
---

The Architecture tab opens the selected project in a same-origin frame. A live session reads project status and offers setup when needed. A published board opens the relative map directory from its snapshot and sends task summaries to the viewer without contacting the local server. Both modes follow the board theme, delegate global search to DevKit, focus linked elements and flows, and open tasks beside the map.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/architecture/web/components/ArchitecturePage.tsx](../../../../../../../../src/features/architecture/web/components/ArchitecturePage.tsx) | [src/features/architecture/api/groma-plugin.ts](../../../../../../../../src/features/architecture/api/groma-plugin.ts) | Embeds the map viewer | iframe |
| [src/features/architecture/web/components/ArchitecturePage.tsx](../../../../../../../../src/features/architecture/web/components/ArchitecturePage.tsx) | [src/features/tasks/web/lib/task-links.ts](../../../../../../../../src/features/tasks/web/lib/task-links.ts) | Opens tasks from the map | In-process call |
| [src/features/architecture/web/components/ArchitecturePage.tsx](../../../../../../../../src/features/architecture/web/components/ArchitecturePage.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Reads map status and workspace links | In-process call |
| [src/features/architecture/web/components/ArchitecturePage.tsx](../../../../../../../../src/features/architecture/web/components/ArchitecturePage.tsx) | [src/features/architecture/services/architecture-snapshot.ts](../../../../../../../../src/features/architecture/services/architecture-snapshot.ts) | Builds the task snapshot from published records | In-process call |
| [src/features/architecture/web/components/ArchitecturePage.tsx](../../../../../../../../src/features/architecture/web/components/ArchitecturePage.tsx) | [engines/groma/src/features/visualization/web/embedding.ts](../../../../../../../../engines/groma/src/features/visualization/web/embedding.ts) | Sends published tasks and theme changes to the embedded map | postMessage |
