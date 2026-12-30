---
type: C4 Component
title: "R scanner"
status: stable
groma:
  id: scanner-r
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/r/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/r/src/index.ts
---

Experimental R source inventory and named function outlines through tree-sitter.
