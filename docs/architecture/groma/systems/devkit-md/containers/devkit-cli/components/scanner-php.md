---
type: C4 Component
title: PHP scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-php
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/entries.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/http-clients.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/http-curl.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/http-endpoints.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/http-laravel.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/http-routes.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/http-url.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/http.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/outline.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/receivers.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/syntax.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/php/src/tokens.ts
  color: violet
  icon: code
---

PHP source declarations and operations without project dependencies.
