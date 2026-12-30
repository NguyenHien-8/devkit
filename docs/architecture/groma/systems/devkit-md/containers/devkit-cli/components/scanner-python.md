---
type: C4 Component
title: Python scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-python
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/python/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/python/src/index.ts
    - scanner: python
      file: engines/groma/plugins/scanners/python/worker/clients.py
    - scanner: python
      file: engines/groma/plugins/scanners/python/worker/entries.py
    - scanner: typescript
      file: engines/groma/plugins/scanners/python/worker/modules.ts
    - scanner: python
      file: engines/groma/plugins/scanners/python/worker/routes.py
    - scanner: typescript
      file: engines/groma/plugins/scanners/python/worker/runtime.ts
    - scanner: python
      file: engines/groma/plugins/scanners/python/worker/scan.py
    - scanner: python
      file: engines/groma/plugins/scanners/python/worker/sources.py
  color: violet
  icon: code
---

Python source evidence through the standard Python parser.
