---
type: C4 Component
title: Kotlin scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-kotlin
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/kotlin/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/kotlin/src/adapter.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/kotlin/src/index.ts
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Calls.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Declarations.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Endpoints.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Entries.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Json.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Main.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Operations.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Outline.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Parse.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Scan.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Symbols.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Types.kt
    - scanner: kotlin
      file: engines/groma/plugins/scanners/kotlin/worker/md/groma/scanner/Visibility.kt
  color: violet
  icon: sandbox
---

Experimental Kotlin source declarations, outlines and bounded call evidence.
