---
type: C4 Component
title: Go scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-go
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/go/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/go/src/adapter.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/go/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/go/src/sources.ts
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/contract.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/endpoints.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/entries.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/evidence.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/http.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/libraries.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/library_chi.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/library_echo.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/library_gin.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/library_gorilla.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/library_httprouter.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/library_nethttp.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/library_prometheus.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/main.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/mounts.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/outline.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/project.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/requests.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/routers.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/routes.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/tokens.go
    - scanner: go
      file: engines/groma/plugins/scanners/go/worker/values.go
  color: violet
  icon: code
---

Go project evidence through Go language tooling.
