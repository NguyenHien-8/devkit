---
type: C4 Component
title: Architecture page
status: stable
groma:
  id: architecture-page
  parent: web-ui
  code:
    - scanner: react
      file: src/web/components/ArchitecturePage.tsx
    - scanner: typescript
      file: src/web/components/ArchitecturePage.tsx
      symbol: ArchitecturePage
    - scanner: typescript
      file: src/web/lib/groma-links.ts
  technology: iframe
description: Shows the project's Groma map inside the web UI
---

The Architecture tab opens the selected project in a same-origin frame. A live session reads project status and offers setup when needed. A published board opens the relative map directory from its snapshot and sends task summaries to the viewer without contacting the local server. Both modes follow the board theme, delegate global search to DevKit, focus linked elements and flows, and open tasks beside the map.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | Embeds the map viewer | iframe |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/web/lib/task-links.ts](../../../../../../src/web/lib/task-links.ts) | Opens tasks from the map | In-process call |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Reads map status and workspace links | In-process call |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/core/architecture-snapshot.ts](../../../../../../src/core/architecture-snapshot.ts) | Builds the task snapshot from published records | In-process call |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [engines/groma/src/viewers/web/embedding.ts](../../../../../../engines/groma/src/viewers/web/embedding.ts) | Sends published tasks and theme changes to the embedded map | postMessage |
