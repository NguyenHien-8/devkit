---
type: C4 Component
title: Architecture analysis
status: stable
tags:
  - architecture
groma:
  id: groma-analysis
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-plan.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-storage.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/annotate.ts
    - scanner: typescript
      file: engines/groma/src/features/model/source-index.ts
      symbol: sourceIndex
    - scanner: typescript
      file: engines/groma/src/features/relationships/http-relationships.ts
      symbol: httpRelationships
    - scanner: typescript
      file: engines/groma/src/features/relationships/relationship-inference.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/relink.ts
      symbol: relinkElement
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-component-naming.ts
      symbol: componentNames
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-entrypoints.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-evidence.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-reconciler.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-renames.ts
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/scan-source-units.ts
      symbol: sourceUnitGroups
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/source-coverage.ts
      symbol: missingOwnerReason
    - scanner: typescript
      file: engines/groma/src/features/scanning/reconciliation/source-relationships.ts
      symbol: sourceRelationships
    - scanner: typescript
      file: engines/groma/src/features/validation/architecture-findings-worker.ts
    - scanner: typescript
      file: engines/groma/src/features/validation/architecture-findings.ts
    - scanner: typescript
      file: engines/groma/src/features/validation/lint-command.ts
      symbol: registerLintCommand
    - scanner: typescript
      file: engines/groma/src/features/validation/lint-drift.ts
  color: violet
  icon: search
description: Reconciles scanner observations and checks for drift
---

Reconciliation follows file ownership and Git renames while preserving curated descriptions and relationships. Analysis reports stale links and potential duplicate logic for review. Identical normalized bodies are grouped directly. For near matches the engine compares both individual tokens and adjacent token pairs in order, so scattered syntax alone does not connect unrelated operations.

CLI and Browser scans stage OKF changes in a disposable directory. The project lock protects approval, source and model checks, and rollback. A preview never replaces the saved model.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/scanning/reconciliation/scan-reconciler.ts](../../../../../../../../engines/groma/src/features/scanning/reconciliation/scan-reconciler.ts) | [engines/groma/src/features/okf/markdown-emitter.ts](../../../../../../../../engines/groma/src/features/okf/markdown-emitter.ts) | Writes reconciled OKF records | In-process call |
