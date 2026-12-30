---
type: C4 Component
title: C scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-c
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/c/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/c/generate-parser.ts
    - scanner: javascript
      file: engines/groma/plugins/scanners/c/grammar/grammar.cjs
    - scanner: typescript
      file: engines/groma/plugins/scanners/c/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/c/src/macros.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/c/src/parser.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/c/src/source.ts
  color: violet
  icon: sandbox
---

Experimental C source declarations, outlines and unresolved call evidence.
