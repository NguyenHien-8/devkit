---
type: C4 Component
title: "Ada scanner"
status: stable
groma:
  id: scanner-ada
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/ada/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ada/src/declarations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ada/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ada/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ada/src/syntax.ts
---

Experimental Ada source declarations, package units and bounded procedure-call evidence.
