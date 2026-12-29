---
type: C4 Component
title: Architecture compatibility tests
status: stable
groma:
  id: architecture-tests
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/scripts/check-modules.ts
    - scanner: typescript
      file: engines/groma/test/fixtures/source-view/src/orders.ts
    - scanner: typescript
      file: engines/groma/tests/support/helpers.ts
description: Exercises the embedded engine against OKF bundles, scanner manifests, Git revisions, workspace routing and task pins.
---

Compatibility tests cover OKF documents, scanner manifests, Git revisions, workspace routing and task pins. During type checking, check-modules.ts asks TypeScript which modules the engine entry points, build script, workers, renderer and tests reach. It reports unreachable engine sources before release.
