---
type: C4 Component
title: Output formats
status: stable
tags:
  - cli
groma:
  id: output-formats
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/cli/json-output.ts
    - scanner: typescript
      file: src/app/cli/list-row-plain-text.ts
    - scanner: typescript
      file: src/app/cli/watch-json.ts
    - scanner: typescript
      file: src/features/decisions/cli/decision-plain-text.ts
      symbol: formatDecisionPlainText
    - scanner: typescript
      file: src/features/tasks/cli/dependency-graph-text.ts
    - scanner: typescript
      file: src/features/tasks/cli/task-plain-text.ts
    - scanner: typescript
      file: src/shared/utc-date-display.ts
  color: blue
  icon: text
description: Plain text and versioned JSON output for people, scripts and agents
---

Formats tasks, search results, decisions and dependency graphs as `--plain` text or versioned `--json` for scripts and agents. `devkit task list --json --watch` prints a complete new list whenever tasks change. It also formats stored UTC timestamps for display.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/cli/watch-json.ts](../../../../../../../../src/app/cli/watch-json.ts) | [src/infrastructure/git/branch-watch.ts](../../../../../../../../src/infrastructure/git/branch-watch.ts) | Watches for branch changes | In-process call |
