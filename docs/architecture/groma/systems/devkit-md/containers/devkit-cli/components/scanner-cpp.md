---
type: C4 Component
title: C++ scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-cpp
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/generate-parser.ts
    - scanner: javascript
      file: engines/groma/plugins/scanners/cpp/grammar/grammar.cjs
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/src/assets.d.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/src/declarations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/src/macros.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/src/outline.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/cpp/src/syntax.ts
  color: violet
  icon: sandbox
---

Experimental C++ source declarations, outlines and unresolved call evidence.
