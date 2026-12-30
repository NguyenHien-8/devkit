---
type: C4 Component
title: "Mojo scanner"
status: stable
groma:
  id: scanner-mojo
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/mojo/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mojo/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mojo/src/parser.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mojo/src/source.ts
---

Experimental Mojo source declarations, outlines and unresolved call evidence.
