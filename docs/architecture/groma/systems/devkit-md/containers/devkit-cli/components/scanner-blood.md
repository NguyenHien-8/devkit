---
type: C4 Component
title: Blood scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-blood
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/blood/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/blood/src/calls.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/blood/src/declarations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/blood/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/blood/src/parser.ts
  color: violet
  icon: sandbox
---

Experimental Blood declarations, Code outlines, program entries and unresolved calls.
