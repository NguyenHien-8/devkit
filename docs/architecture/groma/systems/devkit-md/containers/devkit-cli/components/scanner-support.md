---
type: C4 Component
title: Scanner utilities
status: stable
tags:
  - scanning
  - tooling
groma:
  id: scanner-support
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/c-storage.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/entry-points/javascript.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/entry-points/source.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/framework-package.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-bindings.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-checker.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-clients.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-forwarding.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-order.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-paths.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-routers.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-routes.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-syntax.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-url.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-uses.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/http-values.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/jvm-package.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/jvm-worker.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/observations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/package-metadata.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/parser-package.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/project-scanner.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/projects.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/token-paste.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/tree-sitter.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript-kinds.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript-operations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript-outline.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/typescript-project.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/verified-archive.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/worker-process.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/workspace-packages.ts
  color: violet
  icon: tools
---

Shared project discovery, entry points, HTTP evidence, parser adapters and worker execution for the language packages.
