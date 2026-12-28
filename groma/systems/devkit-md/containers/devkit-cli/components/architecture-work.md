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
description: Supplies DevKit project tasks to the architecture engine
---

The adapter reads task summaries and details from the project core. A record watcher notifies the engine when work changes, and the session closes the subscription when the viewer stops.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | [src/core/workspace.ts](../../../../../../src/core/workspace.ts) | Loads project tasks | In-process call |
| [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | [src/file-system/watch-project-records.ts](../../../../../../src/file-system/watch-project-records.ts) | Watches for task changes | In-process call |
