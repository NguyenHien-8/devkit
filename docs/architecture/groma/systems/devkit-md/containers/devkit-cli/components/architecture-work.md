---
type: C4 Component
title: Architecture work source
status: stable
tags:
  - core
groma:
  id: architecture-work
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/architecture/services/architecture-snapshot.ts
      symbol: architectureSnapshot
    - scanner: typescript
      file: src/features/architecture/services/architecture-work.ts
      symbol: architectureWorkSource
  color: blue
  icon: integration
description: Supplies DevKit project tasks to the architecture engine
---

The live adapter reads project tasks, loads details on demand and watches records until the viewer closes. The live adapter and the published board use architectureSnapshot to turn tasks into the same ordered list of statuses, assignees, references, modified files and checklist progress. The published board supplies only the tasks included in its export.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/architecture/services/architecture-work.ts](../../../../../../../../src/features/architecture/services/architecture-work.ts) | [src/features/workspaces/services/workspace.ts](../../../../../../../../src/features/workspaces/services/workspace.ts) | Loads project tasks | In-process call |
| [src/features/architecture/services/architecture-work.ts](../../../../../../../../src/features/architecture/services/architecture-work.ts) | [src/infrastructure/storage/watch-project-records.ts](../../../../../../../../src/infrastructure/storage/watch-project-records.ts) | Watches for task changes | In-process call |
| [src/features/architecture/services/architecture-work.ts](../../../../../../../../src/features/architecture/services/architecture-work.ts) | [src/features/architecture/services/architecture-snapshot.ts](../../../../../../../../src/features/architecture/services/architecture-snapshot.ts) | Builds the live task snapshot from project records | In-process call |
