---
type: C4 Component
title: Ruby scanner
status: stable
tags:
  - scanning
  - experimental
groma:
  id: scanner-ruby
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/clients.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/entries.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/erb.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/http-values.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/parser.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/projects.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/routes.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/source.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/syntax.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/ruby/src/tokens.ts
  color: violet
  icon: sandbox
---

Experimental Ruby and ERB declarations, code outlines and literal Rails route evidence.
