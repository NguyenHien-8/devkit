---
type: C4 Component
title: Architecture host
status: stable
groma:
  id: groma-map
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/server/groma-plugin.ts
    - scanner: typescript
      file: src/server/groma-themes.ts
    - scanner: typescript
      file: src/types/groma.ts
  technology: Bun, TypeScript
description: Mounts the engine in the DevKit web server
---

The server mounts the project router under /plugins/groma/ on first use. It matches workspace projects by checkout path, passes theme files and supplies the work source for each project. Shutdown closes the router and its watchers and releases temporary theme files.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | [engines/groma/index.ts](../../../../../../engines/groma/index.ts) | Creates the embedded architecture router | In-process call |
| [src/server/groma-plugin.ts](../../../../../../src/server/groma-plugin.ts) | [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | Creates a work source for each mounted project | In-process call |
