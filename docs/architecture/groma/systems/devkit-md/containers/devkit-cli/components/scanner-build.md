---
type: C4 Component
title: "Architecture tooling"
status: stable
groma:
  id: scanner-build
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/build.ts
    - scanner: typescript
      file: engines/groma/scripts/package-csharp-scanner.ts
---

Builds scanner distributions and host packages. Module checks verify the engine graph before packaging.
