---
type: C4 Component
title: Architecture compatibility tests
status: stable
tags:
  - scanning
  - tooling
groma:
  id: architecture-tests
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/tests/certificate-fixtures.ts
    - scanner: typescript
      file: engines/groma/plugins/tests/elixir-fixture.ts
    - scanner: typescript
      file: engines/groma/plugins/tests/scanner-examples.ts
    - scanner: typescript
      file: engines/groma/test/cli-helpers.ts
    - scanner: typescript
      file: engines/groma/tests/upstream/architecture-model-helpers.ts
    - scanner: typescript
      file: engines/groma/tests/integration/controlled-scan.test.ts
    - scanner: typescript
      file: engines/groma/scripts/check-modules.ts
    - scanner: typescript
      file: engines/groma/test/fixtures/source-view/src/orders.ts
    - scanner: typescript
      file: engines/groma/tests/support/helpers.ts
  color: violet
  icon: test
description: Exercises the embedded engine against OKF bundles, scanner manifests, Git revisions, workspace routing and task pins.
---

Compatibility tests cover OKF documents, scanner manifests, Git revisions, workspace routing and task pins. During type checking, check-modules.ts asks TypeScript which modules the engine entry points, build script, workers, renderer and tests reach. It reports unreachable engine sources before release.
