---
type: C4 Component
title: Dart scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-dart
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/dart/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/dart/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/dart/src/parts.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/dart/src/worker.ts
    - scanner: dart
      file: engines/groma/plugins/scanners/dart/worker/bin/main.dart
    - scanner: dart
      file: engines/groma/plugins/scanners/dart/worker/lib/calls.dart
    - scanner: dart
      file: engines/groma/plugins/scanners/dart/worker/lib/language_versions.dart
    - scanner: dart
      file: engines/groma/plugins/scanners/dart/worker/lib/source.dart
  color: violet
  icon: sandbox
---

Experimental Dart source declarations, outlines and bounded call evidence for Flutter and Serverpod source.
