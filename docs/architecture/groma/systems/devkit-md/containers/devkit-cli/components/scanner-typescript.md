---
type: C4 Component
title: TypeScript scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-typescript
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/compiler.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/files.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/graph.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/http-controllers.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/http-endpoints.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/naming.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/native-checker.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/projects.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/scan.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/source-analysis.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/source-imports.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/source-operations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/source-symbols.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/source-usage.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript/src/structure.ts
  color: violet
  icon: code
---

TypeScript source and call evidence using the native TypeScript SDK.
