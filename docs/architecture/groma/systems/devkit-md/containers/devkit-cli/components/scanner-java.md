---
type: C4 Component
title: Java scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-java
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/build.ts
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/Declarations.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/Http.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/HttpPaths.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/Json.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/Main.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/OkHttpRequests.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/Outline.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/RetrofitRequests.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/Tokens.java
    - scanner: java
      file: engines/groma/plugins/scanners/java/java/md/groma/scanner/Uses.java
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/adapter.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/gradle.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/java-input.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/maven.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/missing-types.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/process.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/java/src/worker.ts
  color: violet
  icon: code
---

Java compiler and project evidence. Framework runtime use is not verified.
