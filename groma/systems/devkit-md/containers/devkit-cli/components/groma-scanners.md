---
type: C4 Component
title: Source scanners
status: stable
groma:
  id: groma-scanners
  parent: devkit-cli
  code:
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
    - scanner: typescript
      file: engines/groma/src/scanner/pool.ts
      symbol: ScannerPool
description: Loads selected language plugins and watches project sources
---

The registry checks configured scanners, runs them in workers and collects source observations. DevKit keeps scanner versions pinned unless automatic updates are enabled. After a one-shot scan, DevKit checks installed npm scanners in the background and rescans only when the selection changes. Watch sessions manage their own update checks.

The web router shares one scanner session per checkout. ScannerPool forwards progress, settings, errors and scan results to subscribers and closes the session when the last subscriber leaves.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/scanner.ts](../../../../../../engines/groma/src/scanner.ts) | [engines/groma/src/scan-reconciler.ts](../../../../../../engines/groma/src/scan-reconciler.ts) | Reconciles source observations with curated records | In-process call |
| [engines/groma/src/scanner/pool.ts](../../../../../../engines/groma/src/scanner/pool.ts) | [engines/groma/src/scanner/session.ts](../../../../../../engines/groma/src/scanner/session.ts) | Creates a shared session with callbacks for the subscribed viewers | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/scanner/session.ts](../../../../../../engines/groma/src/scanner/session.ts) | [engines/groma/src/view-host.ts](../../../../../../engines/groma/src/view-host.ts) | Invokes supplied callbacks: onFold, onPluginsChanged, onSettings | typescript |
