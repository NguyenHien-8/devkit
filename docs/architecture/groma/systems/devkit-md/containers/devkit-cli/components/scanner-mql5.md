---
type: C4 Component
title: "MQL5 scanner"
status: stable
groma:
  id: scanner-mql5
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/mql5/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mql5/src/assets.d.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mql5/src/declarations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mql5/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mql5/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mql5/src/preprocessing.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/mql5/src/syntax.ts
---

Experimental MQL5 source declarations, outlines and unresolved call evidence.
