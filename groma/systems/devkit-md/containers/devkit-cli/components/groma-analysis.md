---
type: C4 Component
title: Architecture analysis
status: stable
groma:
  id: groma-analysis
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/annotate.ts
    - scanner: typescript
      file: engines/groma/src/architecture-findings-worker.ts
    - scanner: typescript
      file: engines/groma/src/architecture-findings.ts
    - scanner: typescript
      file: engines/groma/src/http-relationships.ts
      symbol: httpRelationships
    - scanner: typescript
      file: engines/groma/src/lint-command.ts
      symbol: registerLintCommand
    - scanner: typescript
      file: engines/groma/src/lint-drift.ts
    - scanner: typescript
      file: engines/groma/src/relationship-inference.ts
    - scanner: typescript
      file: engines/groma/src/relink.ts
      symbol: relinkElement
    - scanner: typescript
      file: engines/groma/src/scan-component-naming.ts
      symbol: componentNames
    - scanner: typescript
      file: engines/groma/src/scan-entrypoints.ts
    - scanner: typescript
      file: engines/groma/src/scan-evidence.ts
    - scanner: typescript
      file: engines/groma/src/scan-reconciler.ts
    - scanner: typescript
      file: engines/groma/src/scan-renames.ts
    - scanner: typescript
      file: engines/groma/src/scan-source-units.ts
      symbol: sourceUnitGroups
    - scanner: typescript
      file: engines/groma/src/source-coverage.ts
      symbol: missingOwnerReason
    - scanner: typescript
      file: engines/groma/src/source-index.ts
      symbol: sourceIndex
    - scanner: typescript
      file: engines/groma/src/source-relationships.ts
      symbol: sourceRelationships
description: Reconciles scanner observations and checks for drift
---

Reconciliation follows file ownership and Git renames while preserving curated descriptions and relationships. Analysis reports stale links and potential duplicate logic for review. Identical normalized bodies are grouped directly. For near matches the engine compares both individual tokens and adjacent token pairs in order, so scattered syntax alone does not connect unrelated operations.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/scan-reconciler.ts](../../../../../../engines/groma/src/scan-reconciler.ts) | [engines/groma/src/markdown-emitter.ts](../../../../../../engines/groma/src/markdown-emitter.ts) | Writes reconciled OKF records | In-process call |
