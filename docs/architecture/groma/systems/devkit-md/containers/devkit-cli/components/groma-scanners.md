---
type: C4 Component
title: Source scanners
status: stable
tags:
  - architecture
groma:
  id: groma-scanners
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/package-assets.ts
    - scanner: typescript
      file: engines/groma/packages/scanner/src/discovery.ts
    - scanner: typescript
      file: engines/groma/packages/scanner/src/http.ts
    - scanner: typescript
      file: engines/groma/packages/scanner/src/index.ts
    - scanner: typescript
      file: engines/groma/packages/scanner/src/values.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/cli.ts
      symbol: registerScannerCommands
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/import-scanner.ts
      symbol: importScanner
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/catalog.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/discovery-rules.ts
      symbol: discoveryRuleFindings
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/discovery.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/inventory.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/official-catalog.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/package-manager.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/package-name.ts
      symbol: isNpmPackageName
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/package.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/published.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/readiness.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/selection.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/modules/setup.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/pool.ts
      symbol: ScannerPool
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/registry.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/scan-thread-worker.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/scan-thread.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/session.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/source-watch.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/runtime/watch-patterns.ts
      symbol: compileWatchPatterns
    - scanner: typescript
      file: engines/groma/src/features/scanning/scanner.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/plugins/cli.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/plugins/management.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/plugins/settings-model.ts
    - scanner: typescript
      file: engines/groma/src/features/settings/plugins/settings.ts
  color: violet
  icon: plugin
description: Loads selected language plugins and watches project sources
---

The registry checks configured scanners, runs them in workers and collects source observations. DevKit keeps scanner versions pinned unless automatic updates are enabled. After a one-shot scan, DevKit checks installed npm scanners in the background and rescans only when the selection changes. Browser sessions check for upgrades on request.

The web router shares one scanner session per checkout. ScannerPool forwards progress, settings, errors and scan results to subscribers and closes the session when the last subscriber leaves.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/scanning/scanner.ts](../../../../../../../../engines/groma/src/features/scanning/scanner.ts) | [engines/groma/src/features/scanning/reconciliation/scan-reconciler.ts](../../../../../../../../engines/groma/src/features/scanning/reconciliation/scan-reconciler.ts) | Reconciles source observations with curated records | In-process call |
| [engines/groma/src/features/scanning/runtime/pool.ts](../../../../../../../../engines/groma/src/features/scanning/runtime/pool.ts) | [engines/groma/src/features/scanning/runtime/session.ts](../../../../../../../../engines/groma/src/features/scanning/runtime/session.ts) | Creates a shared session with callbacks for the subscribed viewers | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/scanning/runtime/session.ts](../../../../../../../../engines/groma/src/features/scanning/runtime/session.ts) | [engines/groma/src/app/view-host.ts](../../../../../../../../engines/groma/src/app/view-host.ts) | Invokes supplied callbacks: onFold, onPluginsChanged, onSettings | typescript |
