---
type: C4 Component
title: Workspace record moves
status: stable
tags:
  - workspaces
groma:
  id: workspace-records
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/workspaces/domain/workspace-links.ts
      symbol: prepareRecordMove
    - scanner: typescript
      file: src/features/workspaces/services/workspace-records.ts
  color: pink
  icon: registry
description: Moves documents and decisions between a project and its workspace
---

`devkit doc promote` and `devkit decision promote` move a record from a project up to its workspace, and `demote` moves it back down. The browser offers the same moves. This part locks both projects, gives the record an ID in its new place, moves a document's attachments and updates the links to it in every project. If one of those updates fails, all changed files get their old content back.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/workspaces/services/workspace-records.ts](../../../../../../../../src/features/workspaces/services/workspace-records.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Saves the moved record | In-process call |
| [src/features/workspaces/services/workspace-records.ts](../../../../../../../../src/features/workspaces/services/workspace-records.ts) | [src/infrastructure/storage/assets.ts](../../../../../../../../src/infrastructure/storage/assets.ts) | Moves attachments | In-process call |
| [src/features/workspaces/services/workspace-records.ts](../../../../../../../../src/features/workspaces/services/workspace-records.ts) | [src/features/workspaces/services/workspace.ts](../../../../../../../../src/features/workspaces/services/workspace.ts) | Finds the target project | In-process call |
| [src/features/workspaces/domain/workspace-links.ts](../../../../../../../../src/features/workspaces/domain/workspace-links.ts) | [src/features/records/domain/record-links.ts](../../../../../../../../src/features/records/domain/record-links.ts) | Finds links to rewrite | In-process call |
| [src/features/workspaces/domain/workspace-links.ts](../../../../../../../../src/features/workspaces/domain/workspace-links.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Rewrites linked records | In-process call |
