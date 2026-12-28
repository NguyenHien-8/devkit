---
type: C4 Component
title: Repository history and workspaces
status: stable
groma:
  id: groma-repositories
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/history/comparison.ts
    - scanner: typescript
      file: engines/groma/src/viewers/source/diff-lines.ts
    - scanner: typescript
      file: engines/groma/src/viewers/source/diff.ts
    - scanner: typescript
      file: engines/groma/src/history/file-renames.ts
    - scanner: typescript
      file: engines/groma/src/origin.ts
    - scanner: typescript
      file: engines/groma/src/project-cli.ts
    - scanner: typescript
      file: engines/groma/src/project-discovery.ts
    - scanner: typescript
      file: engines/groma/src/viewers/source/read.ts
    - scanner: typescript
      file: engines/groma/src/repository-listing.ts
      symbol: repositoryListing
    - scanner: typescript
      file: engines/groma/src/history/revisions.ts
    - scanner: typescript
      file: engines/groma/src/history/snapshots.ts
    - scanner: typescript
      file: engines/groma/src/viewers/source/structure.ts
    - scanner: typescript
      file: engines/groma/src/supergraph-authoring.ts
    - scanner: typescript
      file: engines/groma/src/supergraph-drafts.ts
    - scanner: typescript
      file: engines/groma/src/supergraph-flows.ts
    - scanner: typescript
      file: engines/groma/src/history/supergraph-history.ts
    - scanner: typescript
      file: engines/groma/src/supergraph-id.ts
    - scanner: typescript
      file: engines/groma/src/supergraph-links.ts
    - scanner: typescript
      file: engines/groma/src/supergraph-row-blockers.ts
    - scanner: typescript
      file: engines/groma/src/supergraph.ts
    - scanner: typescript
      file: engines/groma/src/viewers/source/highlight.ts
    - scanner: typescript
      file: engines/groma/src/workspace-context.ts
description: Combines repository maps and compares Git revisions
---

Project discovery resolves mounted repositories. The combined model qualifies local IDs and connects cross-project references. Revision readers load historical Markdown and source changes.
