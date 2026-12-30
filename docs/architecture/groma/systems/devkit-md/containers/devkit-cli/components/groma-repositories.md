---
type: C4 Component
title: Repository history and workspaces
status: stable
tags:
  - architecture
groma:
  id: groma-repositories
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/infrastructure/git-environment.ts
    - scanner: typescript
      file: engines/groma/src/shared/repository-path.ts
    - scanner: typescript
      file: engines/groma/src/features/history/comparison.ts
    - scanner: typescript
      file: engines/groma/src/features/history/file-renames.ts
    - scanner: typescript
      file: engines/groma/src/features/history/revisions.ts
    - scanner: typescript
      file: engines/groma/src/features/history/snapshots.ts
    - scanner: typescript
      file: engines/groma/src/features/history/supergraph-history.ts
    - scanner: typescript
      file: engines/groma/src/features/model/origin.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/source/diff-lines.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/source/diff.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/source/highlight.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/source/read.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/source/structure.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/project-cli.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/project-discovery.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/supergraph-authoring.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/supergraph-drafts.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/supergraph-flows.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/supergraph-id.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/supergraph-links.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/supergraph-row-blockers.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/supergraph.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/workspace-context.ts
    - scanner: typescript
      file: engines/groma/src/infrastructure/repository-listing.ts
      symbol: repositoryListing
  color: violet
  icon: repository
description: Combines repository maps and compares Git revisions
---

Project discovery resolves mounted repositories. The combined model qualifies local IDs and connects cross-project references. Revision readers load historical Markdown and source changes.
