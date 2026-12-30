---
type: C4 Component
title: JavaScript scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-javascript
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/declarations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/entries.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/http-requests.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/http.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/outline.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/javascript/src/sources.ts
  color: violet
  icon: code
---

JavaScript source declarations, outlines and operation bodies without project dependencies.
