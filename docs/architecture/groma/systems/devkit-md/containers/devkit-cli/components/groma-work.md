---
type: C4 Component
title: Architecture task links
status: stable
tags:
  - architecture
groma:
  id: groma-work
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/packages/work-source/src/index.ts
    - scanner: typescript
      file: engines/groma/src/features/work/pins.ts
    - scanner: typescript
      file: engines/groma/src/features/work/sources.ts
    - scanner: typescript
      file: engines/groma/src/features/work/status-filter.ts
    - scanner: typescript
      file: engines/groma/src/features/work/supergraph-work.ts
      symbol: createSupergraphWorkSource
  color: violet
  icon: board
description: Maps DevKit tasks and changed files to architecture components
---

Each workspace project supplies a work source. The engine tracks Git renames, qualifies task IDs across projects and maps file references to the components that own them.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/work/sources.ts](../../../../../../../../engines/groma/src/features/work/sources.ts) | [src/features/architecture/services/architecture-work.ts](../../../../../../../../src/features/architecture/services/architecture-work.ts) | Reads tasks and subscribes to project changes | WorkSource factory |
