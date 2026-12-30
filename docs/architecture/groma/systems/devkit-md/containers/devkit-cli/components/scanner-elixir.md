---
type: C4 Component
title: Elixir scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-elixir
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/aliases.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/ash/code-interface.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/ash/domain.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/ash/dsl.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/ash/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/ash/json-api.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/ash/mount.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/ash/resource.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/calls.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/mix.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/modules.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/parser.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/phoenix/endpoints.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/phoenix/paths.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/phoenix/router.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/source.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/syntax.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/elixir/src/tokens.ts
  color: violet
  icon: sandbox
---

Experimental Elixir declarations, code outlines, Phoenix routes and Ash actions, code interfaces and JSON:API routes.
