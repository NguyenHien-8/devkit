---
type: C4 Component
title: Statistics
status: stable
tags:
  - core
groma:
  id: statistics
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/statistics/cli/statistics-plain-text.ts
    - scanner: typescript
      file: src/features/statistics/cli/statistics.ts
    - scanner: typescript
      file: src/features/statistics/domain/statistics-distributions.ts
    - scanner: typescript
      file: src/features/statistics/domain/statistics-model.ts
    - scanner: typescript
      file: src/features/statistics/domain/statistics-portfolio.ts
    - scanner: typescript
      file: src/features/statistics/domain/statistics-rigor.ts
    - scanner: typescript
      file: src/features/statistics/domain/statistics-tasks.ts
    - scanner: typescript
      file: src/features/statistics/domain/statistics-time.ts
    - scanner: typescript
      file: src/features/statistics/domain/statistics.ts
    - scanner: typescript
      file: src/features/statistics/services/statistics-loader.ts
    - scanner: typescript
      file: src/features/statistics/tui/statistics-tui-model.ts
    - scanner: typescript
      file: src/features/statistics/tui/statistics-tui.ts
  color: blue
  icon: chart
description: Project and workspace statistics for the CLI, terminal and web app
---

Loads the tasks of a project or workspace and calculates its numbers for a chosen period: tasks by status, type and priority, finished tasks per week, how long work takes and how long questions wait for an answer, blockers, stale tasks, workload and milestones. It also measures how completely tasks are specified. `devkit statistics`, the Statistics tab in the terminal and the browser use the same calculations.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/statistics/services/statistics-loader.ts](../../../../../../../../src/features/statistics/services/statistics-loader.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Loads tasks | In-process call |
| [src/features/statistics/services/statistics-loader.ts](../../../../../../../../src/features/statistics/services/statistics-loader.ts) | [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | Finds workspace projects | In-process call |
| [src/features/statistics/services/statistics-loader.ts](../../../../../../../../src/features/statistics/services/statistics-loader.ts) | [src/features/statistics/tui/statistics-tui.ts](../../../../../../../../src/features/statistics/tui/statistics-tui.ts) | Reports loading progress | Callback |
