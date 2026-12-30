---
type: C4 Component
title: Swift scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-swift
  parent: devkit-cli
  code:
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/Package.swift
    - scanner: typescript
      file: engines/groma/plugins/scanners/swift/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/swift/src/index.ts
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/worker/Conditions.swift
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/worker/Contract.swift
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/worker/Evidence.swift
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/worker/Names.swift
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/worker/Outline.swift
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/worker/Tokens.swift
    - scanner: swift
      file: engines/groma/plugins/scanners/swift/worker/main.swift
  color: violet
  icon: code
---

Swift source declarations, outlines and operation bodies without project dependencies.
