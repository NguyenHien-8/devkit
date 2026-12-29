---
type: C4 Component
title: Architecture drafts
status: stable
groma:
  id: groma-drafts
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/features/drafts/accept.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/drawn.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/edit.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/graph.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/marks.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/names.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/new-parts.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/old-records.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/page.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/part-ids.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/progress.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/resolve.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/store.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/stored-drafts.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/take-code.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/upgrade-superproject.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/upgrade.ts
    - scanner: typescript
      file: engines/groma/src/features/drafts/write-page.ts
description: Tracks proposed changes and accepts implemented components
---

Draft pages describe planned elements, relationships and flows in Markdown. Acceptance connects the planned parts to scanned evidence and updates the page.
