---
type: C4 Component
title: Architecture tooling
status: stable
tags:
  - scanning
  - tooling
groma:
  id: scanner-build
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/build.ts
    - scanner: typescript
      file: engines/groma/scripts/package-csharp-scanner.ts
  color: violet
  icon: package
---

Builds scanner distributions and host packages. Module checks verify the engine graph before packaging.
