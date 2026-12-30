---
type: C4 Component
title: DevKit Architecture Engine
status: stable
tags:
  - architecture
groma:
  id: devkit
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/index.ts
    - scanner: typescript
      file: engines/groma/scripts/build.ts
      symbol: architectureAssets
    - scanner: typescript
      file: engines/groma/src/app/cli-lifecycle.ts
      symbol: stopOnSignal
    - scanner: typescript
      file: engines/groma/src/app/cli.ts
      symbol: runArchitecture
    - scanner: typescript
      file: engines/groma/src/app/write-commands.ts
      symbol: registerWriteCommands
    - scanner: typescript
      file: engines/groma/src/features/agent-instructions/agent-instructions.ts
    - scanner: typescript
      file: engines/groma/src/features/agent-instructions/instructions.ts
    - scanner: typescript
      file: engines/groma/src/features/setup/cli/init-command-ui.ts
    - scanner: typescript
      file: engines/groma/src/features/setup/cli/init-command.ts
    - scanner: typescript
      file: engines/groma/src/features/setup/cli/initialize.ts
    - scanner: typescript
      file: engines/groma/src/features/setup/welcome/model.ts
    - scanner: typescript
      file: engines/groma/src/features/setup/welcome/view.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/cli/plain-overview.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/cli/plain-world.ts
    - scanner: typescript
      file: engines/groma/src/infrastructure/compiled-asset.ts
      symbol: compiledAsset
    - scanner: typescript
      file: engines/groma/src/shared/brand.ts
    - scanner: typescript
      file: engines/groma/src/shared/command-suggestion.ts
      symbol: commanderSuggestion
    - scanner: typescript
      file: engines/groma/src/shared/list-window.ts
  color: violet
  icon: blueprint
description: Dispatches DevKit architecture commands and exposes the embedded project router
---

The engine entry point exposes project discovery, the web router and the architecture command group. DevKit loads these services on demand and owns the process. The build packages the renderer, worker entry points and runtime assets with the executable.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/index.ts](../../../../../../../../engines/groma/index.ts) | [engines/groma/src/features/workspaces/web/workspace/server.ts](../../../../../../../../engines/groma/src/features/workspaces/web/workspace/server.ts) | Exposes the project and workspace router | In-process call |
| [engines/groma/index.ts](../../../../../../../../engines/groma/index.ts) | [engines/groma/src/features/workspaces/project-discovery.ts](../../../../../../../../engines/groma/src/features/workspaces/project-discovery.ts) | Resolves mounted repositories | In-process call |
| [engines/groma/src/app/cli.ts](../../../../../../../../engines/groma/src/app/cli.ts) | [engines/groma/src/features/scanning/scanner.ts](../../../../../../../../engines/groma/src/features/scanning/scanner.ts) | Runs a one-time scan or watches source changes | In-process call |
| [engines/groma/src/app/cli.ts](../../../../../../../../engines/groma/src/app/cli.ts) | [engines/groma/src/app/view-host.ts](../../../../../../../../engines/groma/src/app/view-host.ts) | Opens the interactive terminal map | In-process call |
| [engines/groma/src/app/cli.ts](../../../../../../../../engines/groma/src/app/cli.ts) | [engines/groma/src/features/export/web/export.ts](../../../../../../../../engines/groma/src/features/export/web/export.ts) | Exports a read-only map or revision comparison | In-process call |
| [engines/groma/src/app/cli.ts](../../../../../../../../engines/groma/src/app/cli.ts) | [engines/groma/src/app/write-commands.ts](../../../../../../../../engines/groma/src/app/write-commands.ts) | Registers architecture edits and lifecycle commands | In-process call |
| [engines/groma/src/app/cli.ts](../../../../../../../../engines/groma/src/app/cli.ts) | [engines/groma/src/features/scanning/runtime/cli.ts](../../../../../../../../engines/groma/src/features/scanning/runtime/cli.ts) | Starts an opt-in npm scanner refresh after each one-shot project scan | DevKit CLI |
