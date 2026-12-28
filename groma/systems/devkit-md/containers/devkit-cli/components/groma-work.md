---
type: C4 Component
title: Architecture task links
status: stable
groma:
  id: groma-work
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/work/sources.ts
    - scanner: typescript
      file: engines/groma/src/work/pins.ts
    - scanner: typescript
      file: engines/groma/src/work/status-filter.ts
    - scanner: typescript
      file: engines/groma/src/work/supergraph-work.ts
      symbol: createSupergraphWorkSource
    - scanner: typescript
      file: engines/groma/packages/work-source/src/index.ts
description: Maps DevKit tasks and changed files to architecture components
---

Each workspace project supplies a work source. The engine tracks Git renames, qualifies task IDs across projects and maps file references to the components that own them.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/work/sources.ts](../../../../../../engines/groma/src/work/sources.ts) | [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | Reads tasks and subscribes to project changes | WorkSource factory |
