---
type: C4 Component
title: Source scanners
status: stable
groma:
  id: groma-scanners
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/scanner/background-updates.ts
      symbol: startBackgroundScannerUpdates
    - scanner: typescript
      file: engines/groma/src/scanner/modules/catalog.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/discovery-rules.ts
      symbol: discoveryRuleFindings
    - scanner: typescript
      file: engines/groma/packages/scanner/src/http.ts
    - scanner: typescript
      file: engines/groma/src/scanner/import-scanner.ts
      symbol: importScanner
    - scanner: typescript
      file: engines/groma/src/scanner/modules/inventory.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/discovery.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/selection.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/official-catalog.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/package-manager.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/package-name.ts
      symbol: isNpmPackageName
    - scanner: typescript
      file: engines/groma/src/scanner/modules/package.ts
    - scanner: typescript
      file: engines/groma/src/plugins/cli.ts
    - scanner: typescript
      file: engines/groma/src/plugins/management.ts
    - scanner: typescript
      file: engines/groma/src/plugins/settings-model.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/published.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/readiness.ts
    - scanner: typescript
      file: engines/groma/src/scanner/registry.ts
    - scanner: typescript
      file: engines/groma/src/scanner/scan-thread-worker.ts
    - scanner: typescript
      file: engines/groma/src/scanner/scan-thread.ts
    - scanner: typescript
      file: engines/groma/src/scanner/cli.ts
      symbol: registerScannerCommands
    - scanner: typescript
      file: engines/groma/src/scanner/session.ts
    - scanner: typescript
      file: engines/groma/packages/scanner/src/index.ts
    - scanner: typescript
      file: engines/groma/src/scanner.ts
    - scanner: typescript
      file: engines/groma/src/plugins/settings.ts
    - scanner: typescript
      file: engines/groma/src/scanner/modules/setup.ts
    - scanner: typescript
      file: engines/groma/src/scanner/source-watch.ts
    - scanner: typescript
      file: engines/groma/packages/scanner/src/discovery.ts
    - scanner: typescript
      file: engines/groma/packages/scanner/src/values.ts
    - scanner: typescript
      file: engines/groma/src/scanner/watch-patterns.ts
      symbol: compileWatchPatterns
description: Loads selected language plugins and watches project sources
---

The registry checks configured scanners and runs them in workers. It collects source observations and monitors changes. The project pins scanner releases independently of the DevKit executable.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/scanner.ts](../../../../../../engines/groma/src/scanner.ts) | [engines/groma/src/scan-reconciler.ts](../../../../../../engines/groma/src/scan-reconciler.ts) | Reconciles source observations with curated records | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/scanner/session.ts](../../../../../../engines/groma/src/scanner/session.ts) | [engines/groma/src/view-host.ts](../../../../../../engines/groma/src/view-host.ts) | Invokes supplied callbacks: onFold, onPluginsChanged, onSettings | typescript |
| [engines/groma/src/scanner/session.ts](../../../../../../engines/groma/src/scanner/session.ts) | [engines/groma/src/viewers/web/map-session.ts](../../../../../../engines/groma/src/viewers/web/map-session.ts) | Invokes supplied callbacks: onFold, onPluginsChanged, onSettings, watchesFile | typescript |
| [engines/groma/src/scanner/session.ts](../../../../../../engines/groma/src/scanner/session.ts) | [engines/groma/src/viewers/web/project-site.ts](../../../../../../engines/groma/src/viewers/web/project-site.ts) | Invokes supplied callback: onProgress | typescript |
