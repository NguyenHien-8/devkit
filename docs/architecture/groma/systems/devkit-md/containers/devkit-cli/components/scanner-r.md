---
type: C4 Component
title: R scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-r
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/r/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/r/src/index.ts
  color: violet
  icon: sandbox
---

Experimental R source inventory and named function outlines through tree-sitter.
