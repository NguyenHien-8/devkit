---
type: C4 Component
title: Architecture work source
status: stable
groma:
  id: architecture-work
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/core/architecture-work.ts
      symbol: architectureWorkSource
    - scanner: typescript
      file: src/core/architecture-snapshot.ts
      symbol: architectureSnapshot
description: Supplies DevKit project tasks to the architecture engine
---

The live adapter reads project tasks, loads details on demand and watches records until the viewer closes. The live adapter and the published board use architectureSnapshot to turn tasks into the same ordered list of statuses, assignees, references, modified files and checklist progress. The published board supplies only the tasks included in its export.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | [src/core/workspace.ts](../../../../../../src/core/workspace.ts) | Loads project tasks | In-process call |
| [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | [src/file-system/watch-project-records.ts](../../../../../../src/file-system/watch-project-records.ts) | Watches for task changes | In-process call |
| [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | [src/core/architecture-snapshot.ts](../../../../../../src/core/architecture-snapshot.ts) | Builds the live task snapshot from project records | In-process call |
