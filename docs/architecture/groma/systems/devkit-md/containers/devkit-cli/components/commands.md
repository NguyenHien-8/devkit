---
type: C4 Component
title: Commands
status: stable
tags:
  - cli
groma:
  id: commands
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/cli.ts
    - scanner: typescript
      file: src/app/cli/cli-parent.ts
    - scanner: typescript
      file: src/app/cli/completion.ts
    - scanner: typescript
      file: src/app/cli/completions/command-structure.ts
    - scanner: typescript
      file: src/app/cli/completions/data-providers.ts
    - scanner: typescript
      file: src/app/cli/completions/helper.ts
    - scanner: typescript
      file: src/app/cli/help-schema.ts
    - scanner: typescript
      file: src/app/cli/read-output-mode.ts
    - scanner: typescript
      file: src/app/cli/report-refusal.ts
      symbol: reportRefusal
    - scanner: typescript
      file: src/app/tui/root-entry.ts
    - scanner: typescript
      file: src/features/tasks/cli/task-wizard.ts
    - scanner: typescript
      file: src/shared/list-window.ts
    - scanner: typescript
      file: src/features/architecture/cli/architecture.ts
      symbol: registerArchitectureCommands
    - scanner: typescript
      file: src/features/tasks/cli/board.ts
      symbol: registerBoardCommands
    - scanner: typescript
      file: src/features/export/cli/browser.ts
      symbol: registerBrowserCommands
    - scanner: typescript
      file: src/features/tasks/cli/cleanup.ts
      symbol: registerCleanupCommands
    - scanner: typescript
      file: src/features/records/cli/commands.ts
      symbol: registerRecordCommands
    - scanner: typescript
      file: src/features/overview/cli/overview.ts
      symbol: registerOverviewCommands
    - scanner: typescript
      file: src/app/cli/project.ts
    - scanner: typescript
      file: src/features/records/cli/doctor.ts
      symbol: registerDoctorCommands
    - scanner: typescript
      file: src/features/drafts/cli/draft.ts
      symbol: registerDraftCommands
    - scanner: typescript
      file: src/features/tasks/cli/edit-options.ts
    - scanner: typescript
      file: src/features/tasks/cli/edit.ts
    - scanner: typescript
      file: src/features/settings/cli/init.ts
      symbol: registerInitCommands
    - scanner: typescript
      file: src/app/cli/options.ts
    - scanner: typescript
      file: src/features/statistics/cli/register.ts
      symbol: registerStatisticsCommands
    - scanner: typescript
      file: src/features/tasks/cli/task.ts
  technology: Commander, @clack/prompts
  color: blue
  icon: terminal
description: Parses devkit commands and runs them against the core
---

The application entrypoint registers commands from the feature modules. The CLI resolves the active project, validates flags and dispatches task, draft, milestone, document, decision, workspace and architecture commands. It also starts the terminal and browser, handles command help and completion, and supports plain text and JSON output for automation.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/cli.ts](../../../../../../../../src/app/cli.ts) | [src/app/tui/unified-view.ts](../../../../../../../../src/app/tui/unified-view.ts) | Opens the terminal UI | In-process call |
| [src/app/cli.ts](../../../../../../../../src/app/cli.ts) | [src/features/agent-instructions/cli/instructions.ts](../../../../../../../../src/features/agent-instructions/cli/instructions.ts) | Prints workflow guides | devkit agent-instructions |
| [src/app/cli.ts](../../../../../../../../src/app/cli.ts) | [src/features/workspaces/cli/workspace.ts](../../../../../../../../src/features/workspaces/cli/workspace.ts) | Manages workspace projects | devkit workspace |
| [src/features/tasks/cli/task.ts](../../../../../../../../src/features/tasks/cli/task.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Runs task operations | In-process call |
| [src/features/export/cli/browser.ts](../../../../../../../../src/features/export/cli/browser.ts) | [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | Starts the web server | devkit browser |
| [src/features/tasks/cli/task.ts](../../../../../../../../src/features/tasks/cli/task.ts) | [src/app/cli/json-output.ts](../../../../../../../../src/app/cli/json-output.ts) | Prints versioned JSON | In-process call |
| [src/features/tasks/cli/task.ts](../../../../../../../../src/features/tasks/cli/task.ts) | [src/features/tasks/cli/task-plain-text.ts](../../../../../../../../src/features/tasks/cli/task-plain-text.ts) | Prints plain task text | In-process call |
| [src/features/settings/cli/init.ts](../../../../../../../../src/features/settings/cli/init.ts) | [src/app/init.ts](../../../../../../../../src/app/init.ts) | Initializes projects | devkit init |
| [src/features/tasks/cli/task.ts](../../../../../../../../src/features/tasks/cli/task.ts) | [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | Builds task details | In-process call |
| [src/features/statistics/cli/register.ts](../../../../../../../../src/features/statistics/cli/register.ts) | [src/features/statistics/cli/statistics.ts](../../../../../../../../src/features/statistics/cli/statistics.ts) | Shows project statistics | devkit statistics |
| [src/features/settings/cli/init.ts](../../../../../../../../src/features/settings/cli/init.ts) | [src/features/agent-instructions/agent-instructions.ts](../../../../../../../../src/features/agent-instructions/agent-instructions.ts) | Installs agent instructions | devkit init |
| [src/features/records/cli/doctor.ts](../../../../../../../../src/features/records/cli/doctor.ts) | [src/features/tasks/services/duplicate-task-repair.ts](../../../../../../../../src/features/tasks/services/duplicate-task-repair.ts) | Finds duplicate task IDs | devkit doctor |
| [src/features/tasks/cli/task.ts](../../../../../../../../src/features/tasks/cli/task.ts) | [src/features/tasks/cli/task-flow.ts](../../../../../../../../src/features/tasks/cli/task-flow.ts) | Prints dependency steps | devkit task flow |
| [src/features/tasks/cli/task.ts](../../../../../../../../src/features/tasks/cli/task.ts) | [src/features/workspaces/cli/subproject-read.ts](../../../../../../../../src/features/workspaces/cli/subproject-read.ts) | Lists workspace records | In-process call |
| [src/features/export/cli/browser.ts](../../../../../../../../src/features/export/cli/browser.ts) | [src/features/export/services/browser-export.ts](../../../../../../../../src/features/export/services/browser-export.ts) | Exports a static site | devkit browser export |
| [src/features/tasks/cli/board.ts](../../../../../../../../src/features/tasks/cli/board.ts) | [src/features/tasks/services/board.ts](../../../../../../../../src/features/tasks/services/board.ts) | Exports the board | devkit board export |
| [src/features/records/cli/commands.ts](../../../../../../../../src/features/records/cli/commands.ts) | [src/shared/tui/markdown-document.ts](../../../../../../../../src/shared/tui/markdown-document.ts) | Opens a Markdown file | devkit doc view |
| [src/features/tasks/cli/task.ts](../../../../../../../../src/features/tasks/cli/task.ts) | [src/features/tasks/tui/task-viewer-with-search.ts](../../../../../../../../src/features/tasks/tui/task-viewer-with-search.ts) | Opens one task | devkit task view |
| [src/features/architecture/cli/architecture.ts](../../../../../../../../src/features/architecture/cli/architecture.ts) | [engines/groma/index.ts](../../../../../../../../engines/groma/index.ts) | Runs devkit architecture commands | In-process call |
| [src/features/architecture/cli/architecture.ts](../../../../../../../../src/features/architecture/cli/architecture.ts) | [src/features/architecture/services/architecture-work.ts](../../../../../../../../src/features/architecture/services/architecture-work.ts) | Provides task data for terminal maps | In-process call |
| [src/features/records/cli/commands.ts](../../../../../../../../src/features/records/cli/commands.ts) | [src/features/workspaces/services/workspace-records.ts](../../../../../../../../src/features/workspaces/services/workspace-records.ts) | Moves records between projects | devkit doc promote |
