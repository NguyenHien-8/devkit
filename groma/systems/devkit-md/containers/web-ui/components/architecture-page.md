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

The page opens the selected project in the embedded viewer or offers map setup for a new project. It synchronizes light and dark themes, delegates global search to DevKit and opens tasks beside the map. Task references can focus a component or flow.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | Embeds the map viewer | iframe |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/web/lib/task-links.ts](../../../../../../src/web/lib/task-links.ts) | Opens tasks from the map | In-process call |
| [src/web/components/ArchitecturePage.tsx](../../../../../../src/web/components/ArchitecturePage.tsx) | [src/web/lib/api.ts](../../../../../../src/web/lib/api.ts) | Reads map status and workspace links | In-process call |
