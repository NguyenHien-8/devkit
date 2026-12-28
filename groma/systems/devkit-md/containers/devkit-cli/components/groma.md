---
type: C4 Component
title: Groma architecture engine
status: stable
groma:
  id: groma
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/brand.ts
    - scanner: typescript
      file: engines/groma/scripts/build.ts
      symbol: architectureAssets
    - scanner: typescript
      file: engines/groma/src/cli-lifecycle.ts
      symbol: stopOnSignal
    - scanner: typescript
      file: engines/groma/src/command-suggestion.ts
      symbol: commanderSuggestion
    - scanner: typescript
      file: engines/groma/src/compiled-asset.ts
      symbol: compiledAsset
    - scanner: typescript
      file: engines/groma/index.ts
    - scanner: typescript
      file: engines/groma/src/init-command-ui.ts
    - scanner: typescript
      file: engines/groma/src/init-command.ts
    - scanner: typescript
      file: engines/groma/src/initialize.ts
    - scanner: typescript
      file: engines/groma/src/instructions.ts
    - scanner: typescript
      file: engines/groma/src/list-window.ts
    - scanner: typescript
      file: engines/groma/src/plain-overview.ts
    - scanner: typescript
      file: engines/groma/src/plain-world.ts
    - scanner: typescript
      file: engines/groma/src/agent-instructions.ts
    - scanner: typescript
      file: engines/groma/src/cli.ts
      symbol: runArchitecture
    - scanner: typescript
      file: engines/groma/src/welcome/model.ts
    - scanner: typescript
      file: engines/groma/src/welcome/view.ts
    - scanner: typescript
      file: engines/groma/src/write-commands.ts
      symbol: registerWriteCommands
description: Dispatches DevKit architecture commands and exposes the embedded project router
---

The engine entry point exposes project discovery, the web router and the architecture command group. DevKit loads these services on demand and owns the process. The build packages the renderer, worker entry points and runtime assets with the executable.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/index.ts](../../../../../../engines/groma/index.ts) | [engines/groma/src/viewers/web/workspace/server.ts](../../../../../../engines/groma/src/viewers/web/workspace/server.ts) | Exposes the project and workspace router | In-process call |
| [engines/groma/index.ts](../../../../../../engines/groma/index.ts) | [engines/groma/src/project-discovery.ts](../../../../../../engines/groma/src/project-discovery.ts) | Resolves mounted repositories | In-process call |
| [engines/groma/src/cli.ts](../../../../../../engines/groma/src/cli.ts) | [engines/groma/src/scanner.ts](../../../../../../engines/groma/src/scanner.ts) | Runs a one-time scan or watches source changes | In-process call |
| [engines/groma/src/cli.ts](../../../../../../engines/groma/src/cli.ts) | [engines/groma/src/view-host.ts](../../../../../../engines/groma/src/view-host.ts) | Opens the interactive terminal map | In-process call |
| [engines/groma/src/cli.ts](../../../../../../engines/groma/src/cli.ts) | [engines/groma/src/viewers/web/export.ts](../../../../../../engines/groma/src/viewers/web/export.ts) | Exports a read-only map or revision comparison | In-process call |
| [engines/groma/src/cli.ts](../../../../../../engines/groma/src/cli.ts) | [engines/groma/src/write-commands.ts](../../../../../../engines/groma/src/write-commands.ts) | Registers architecture edits and lifecycle commands | In-process call |
| [engines/groma/src/cli.ts](../../../../../../engines/groma/src/cli.ts) | [engines/groma/src/scanner/cli.ts](../../../../../../engines/groma/src/scanner/cli.ts) | Starts an opt-in npm scanner refresh after each one-shot project scan | DevKit CLI |
