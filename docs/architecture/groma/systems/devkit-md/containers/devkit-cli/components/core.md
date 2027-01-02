---
type: C4 Component
title: Core
status: stable
tags:
  - core
groma:
  id: core
  parent: devkit-cli
  code:
    - scanner: typescript
      file: shared/text.ts
    - scanner: typescript
      file: src/app/devkit.ts
    - scanner: typescript
      file: src/app/index.ts
    - scanner: typescript
      file: src/features/records/domain/mutation-state.ts
    - scanner: typescript
      file: src/features/tasks/domain/assignee.ts
      symbol: normalizeAssignee
    - scanner: typescript
      file: src/features/tasks/domain/due-date.ts
      symbol: normalizeDueDate
    - scanner: typescript
      file: src/features/tasks/domain/reorder.ts
    - scanner: typescript
      file: src/features/tasks/domain/status-callback.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-builders.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-edit-builder.ts
      symbol: buildTaskUpdateInput
    - scanner: typescript
      file: src/features/tasks/domain/task-sorting.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-updated-date.ts
      symbol: upsertTaskUpdatedDate
    - scanner: typescript
      file: src/features/tasks/types/task-edit-args.ts
    - scanner: typescript
      file: src/infrastructure/system/editor.ts
    - scanner: typescript
      file: src/shared/list-values.ts
    - scanner: typescript
      file: src/shared/revision.ts
    - scanner: typescript
      file: src/shared/types/index.ts
    - scanner: typescript
      file: src/shared/utc-timestamp.ts
    - scanner: typescript
      file: src/app/project-storage.ts
    - scanner: typescript
      file: src/features/records/types/records.ts
  color: blue
  icon: core
description: Shared domain API every surface uses to read and change DevKit data
---

The CLI, terminal and web server each use a Core for the project. It validates changes to tasks, drafts, docs, decisions and milestones, refuses a save when the file changed after it was read, keeps the content store current and opens the developer's editor for raw edits. It can also commit through Git and run the configured status change callback. Each feature owns its domain types and rules. Project storage binds the filesystem, Git, record IDs and readers to the same project. Switching projects replaces that binding after disposing the search and cache subscriptions.

Code Quality uses this project binding to select one authorized source root. Its application service in src/features/code-quality/services/application.ts serves the CLI and Task Continuity. Providers describe native tools and parse results. Shared execution owns authorization, limits, report validation and revision-scoped evidence. The planner in src/features/code-quality/services/plan.ts groups compatible checks. The policy evaluator uses private owner evidence to report remaining gates to Tasks, Specification reviews and Continuity. The static registry in src/features/code-quality/domain/coverage-readers.ts selects bounded format readers in domain/readers. They emit a versioned measurement model. The import service verifies ownership, source locations, revision and report digests. Only identifiable lines contribute to executable line gates. The Git inventory and domain/source-path.ts resolve package and producer paths. The import service binds generated lines to verified originals. The campaign model in src/features/code-quality/domain/campaign.ts reconciles expected scopes and delegates unit compatibility to domain/measurement.ts. The rollup service reads authorized repository partitions using the workspace scope tree. CI verifies native reports and retains the aggregate with a per-module Actions summary.

Coverage history in src/features/code-quality/services/snapshots.ts binds campaign observations to owner-private artifacts. The coverage-store.ts service verifies content before publishing immutable manifests, derives lookup indexes and protects managed evidence during cleanup. Historical measurements never substitute for current gate evaluation.

The coverage CLI reads a bounded history through src/features/code-quality/services/analyze-history.ts. The domain compares canonical executable units using Git correspondence from services/patch.ts. Saved Architecture ownership can annotate findings without affecting the counters or evidence validity. Coverage gates evaluate canonical observations against inherited policy and comparable revisions. Local and CI reports share that decision, while publication verifies the artifact handoff independently.

Native coverage recipes in src/features/code-quality/providers declare package markers, version probes and test and export steps. The shared supervisor runs authorized tools. The native-collect.ts service validates private artifacts through the reader registry while bun-collect.ts reconciles Bun passes against JUnit. The planner combines compatible checks without treating optional tool failures as measured coverage.

The local Browser, CLI and MCP share the owner-bound read service in src/features/code-quality/services/dashboard.ts. Test observations use a separate versioned model and private collection. The dashboard joins snapshots and test results through immutable references. Its source windows require both repository access and matching source digests.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Saves and loads records | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/infrastructure/git/operations.ts](../../../../../../../../src/infrastructure/git/operations.ts) | Auto-commits changes | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/infrastructure/cache/content-store.ts](../../../../../../../../src/infrastructure/cache/content-store.ts) | Publishes saved tasks | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/features/tasks/services/task-loader.ts](../../../../../../../../src/features/tasks/services/task-loader.ts) | Loads branch task state | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/features/tasks/domain/task-identity-index.ts](../../../../../../../../src/features/tasks/domain/task-identity-index.ts) | Resolves task identities | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/shared/status.ts](../../../../../../../../src/shared/status.ts) | Validates statuses | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/infrastructure/storage/content-reader.ts](../../../../../../../../src/infrastructure/storage/content-reader.ts) | Reads docs and decisions | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/features/tasks/domain/workflow-history.ts](../../../../../../../../src/features/tasks/domain/workflow-history.ts) | Records workflow history | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/infrastructure/storage/assets.ts](../../../../../../../../src/infrastructure/storage/assets.ts) | Saves uploaded files | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/features/records/domain/record-backlinks.ts](../../../../../../../../src/features/records/domain/record-backlinks.ts) | Finds linked records | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/features/search/services/search-service.ts](../../../../../../../../src/features/search/services/search-service.ts) | Creates the search index | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/features/tasks/domain/task-links.ts](../../../../../../../../src/features/tasks/domain/task-links.ts) | Updates links to records | In-process call |
| [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | [src/infrastructure/git/branch-watch.ts](../../../../../../../../src/infrastructure/git/branch-watch.ts) | Watches other branches | In-process call |
