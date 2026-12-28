---
type: C4 Component
title: Commands
status: stable
groma:
  id: commands
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/cli.ts
    - scanner: typescript
      file: src/commands/help-schema.ts
    - scanner: typescript
      file: src/utils/list-window.ts
    - scanner: typescript
      file: src/utils/read-output-mode.ts
    - scanner: typescript
      file: src/ui/root-entry.ts
    - scanner: typescript
      file: src/commands/task-wizard.ts
    - scanner: typescript
      file: src/commands/completion.ts
    - scanner: typescript
      file: src/completions/helper.ts
    - scanner: typescript
      file: src/completions/command-structure.ts
    - scanner: typescript
      file: src/completions/data-providers.ts
    - scanner: typescript
      file: src/commands/report-refusal.ts
      symbol: reportRefusal
    - scanner: typescript
      file: src/utils/cli-parent.ts
  technology: Commander, @clack/prompts
description: Parses devkit commands and runs them against the core
---

The CLI resolves the active project, validates flags and dispatches task, draft, milestone, document, decision, workspace and architecture commands. It also starts the terminal and browser, handles command help and completion, and supports plain text and JSON output for automation.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/devkit.ts](../../../../../../src/core/devkit.ts) | Runs task operations | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/server/index.ts](../../../../../../src/server/index.ts) | Starts the web server | devkit browser |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/ui/unified-view.ts](../../../../../../src/ui/unified-view.ts) | Opens the terminal UI | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/formatters/json-output.ts](../../../../../../src/formatters/json-output.ts) | Prints versioned JSON | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/formatters/task-plain-text.ts](../../../../../../src/formatters/task-plain-text.ts) | Prints plain task text | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/init.ts](../../../../../../src/core/init.ts) | Initializes projects | devkit init |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/task-detail.ts](../../../../../../src/core/task-detail.ts) | Builds task details | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/statistics.ts](../../../../../../src/commands/statistics.ts) | Shows project statistics | devkit statistics |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/project-list-queries.ts](../../../../../../src/core/project-list-queries.ts) | Searches tasks and docs | devkit search |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/agent-instructions.ts](../../../../../../src/agent-instructions.ts) | Installs agent instructions | devkit init |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/config-schema.ts](../../../../../../src/core/config-schema.ts) | Checks setting changes | devkit config |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/instructions.ts](../../../../../../src/commands/instructions.ts) | Prints workflow guides | devkit agent-instructions |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/duplicate-task-repair.ts](../../../../../../src/core/duplicate-task-repair.ts) | Finds duplicate task IDs | devkit doctor |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/milestones.ts](../../../../../../src/core/milestones.ts) | Manages milestones | devkit milestone |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/task-flow.ts](../../../../../../src/commands/task-flow.ts) | Prints dependency steps | devkit task flow |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/workspace.ts](../../../../../../src/commands/workspace.ts) | Manages workspace projects | devkit workspace |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/commands/subproject-read.ts](../../../../../../src/commands/subproject-read.ts) | Lists workspace records | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/workspace-records.ts](../../../../../../src/core/workspace-records.ts) | Moves records between projects | devkit doc promote |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/server/browser-export.ts](../../../../../../src/server/browser-export.ts) | Exports a static site | devkit browser export |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/board.ts](../../../../../../src/board.ts) | Exports the board | devkit board export |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/ui/markdown-document.ts](../../../../../../src/ui/markdown-document.ts) | Opens a Markdown file | devkit doc view |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/ui/task-viewer-with-search.ts](../../../../../../src/ui/task-viewer-with-search.ts) | Opens one task | devkit task view |
| [src/cli.ts](../../../../../../src/cli.ts) | [engines/groma/index.ts](../../../../../../engines/groma/index.ts) | Runs devkit architecture commands | In-process call |
| [src/cli.ts](../../../../../../src/cli.ts) | [src/core/architecture-work.ts](../../../../../../src/core/architecture-work.ts) | Provides task data for terminal maps | In-process call |
