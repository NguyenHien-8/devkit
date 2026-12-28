---
type: C4 Component
title: Architecture compatibility tests
status: stable
groma:
  id: architecture-tests
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/tests/helpers.ts
    - scanner: typescript
      file: engines/groma/test/fixtures/source-view/src/orders.ts
description: Exercises the embedded engine against OKF bundles, scanner manifests, Git revisions, workspace routing and task pins.
---
