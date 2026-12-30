---
type: C4 Component
title: Angular scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-angular
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/src/directives.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/src/http.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/src/project.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/src/scan.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/angular/src/template.ts
  color: violet
  icon: code
---

Complementary Angular framework evidence with its own compatible TypeScript tooling.
