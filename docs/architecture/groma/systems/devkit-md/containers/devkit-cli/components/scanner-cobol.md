---
type: C4 Component
title: COBOL scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-cobol
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/cobol/build.ts
    - scanner: java
      file: engines/groma/plugins/scanners/cobol/java/md/groma/cobol/Engine.java
    - scanner: java
      file: engines/groma/plugins/scanners/cobol/java/md/groma/cobol/Main.java
    - scanner: java
      file: engines/groma/plugins/scanners/cobol/java/md/groma/cobol/Source.java
    - scanner: typescript
      file: engines/groma/plugins/scanners/cobol/src/index.ts
  color: violet
  icon: sandbox
---

IBM fixed-format COBOL programs, local copybooks and bounded CALL evidence.
