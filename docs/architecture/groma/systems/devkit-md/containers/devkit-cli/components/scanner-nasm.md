---
type: C4 Component
title: "NASM scanner"
status: stable
groma:
  id: scanner-nasm
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/nasm/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/nasm/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/nasm/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/nasm/src/preprocess.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/nasm/src/reserved-words.ts
---

NASM x86-64 source, macro-aware routine locations and local calls in one Linux configuration.
