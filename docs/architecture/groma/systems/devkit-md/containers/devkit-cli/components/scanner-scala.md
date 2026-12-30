---
type: C4 Component
title: Scala scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-scala
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/scala/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/scala/src/adapter.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/scala/src/index.ts
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Calls.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Json.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Main.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Operations.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Outline.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Parse.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Scan.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Stats.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Symbols.scala
    - scanner: scala
      file: engines/groma/plugins/scanners/scala/worker/src/main/scala/md/groma/scanner/Visibility.scala
  color: violet
  icon: sandbox
---

Experimental Scala 3 source declarations, outlines and bounded call evidence.
