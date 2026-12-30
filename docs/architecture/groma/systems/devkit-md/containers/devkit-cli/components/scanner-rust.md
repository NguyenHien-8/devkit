---
type: C4 Component
title: Rust scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-rust
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/rust/build.ts
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/client.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/endpoints.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/handlers.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/main.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/outline.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/patterns.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/placement.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/requests.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/scan.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/text.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/tokens.rs
    - scanner: rust
      file: engines/groma/plugins/scanners/rust/native/src/url.rs
    - scanner: typescript
      file: engines/groma/plugins/scanners/rust/notices.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/rust/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/rust/src/project.ts
  color: violet
  icon: code
---

Rust project evidence through established semantic tooling.
