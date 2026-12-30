---
type: C4 Component
title: Architecture host
status: stable
tags:
  - server
groma:
  id: groma-map
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/architecture/api/groma-plugin.ts
    - scanner: typescript
      file: src/features/architecture/types/groma.ts
  technology: Bun, TypeScript
  color: orange
  icon: map
description: Mounts the engine in the DevKit web server
---

The server mounts the project router under /plugins/groma/ on first use. It matches workspace projects by checkout path, passes theme files and supplies the work source for each project. Shutdown closes the router and its watchers and releases temporary theme files.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/architecture/api/groma-plugin.ts](../../../../../../../../src/features/architecture/api/groma-plugin.ts) | [engines/groma/index.ts](../../../../../../../../engines/groma/index.ts) | Creates the embedded architecture router | In-process call |
| [src/features/architecture/api/groma-plugin.ts](../../../../../../../../src/features/architecture/api/groma-plugin.ts) | [src/features/architecture/services/architecture-work.ts](../../../../../../../../src/features/architecture/services/architecture-work.ts) | Creates a work source for each mounted project | In-process call |
