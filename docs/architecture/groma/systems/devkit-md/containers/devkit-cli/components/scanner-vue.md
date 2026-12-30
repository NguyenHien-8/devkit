---
type: C4 Component
title: Vue scanner
status: stable
tags:
  - scanning
  - stable
groma:
  id: scanner-vue
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/http.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/operations.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/outline.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/project.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/server-routes.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/vue/src/sfc.ts
  color: violet
  icon: code
---

Complementary Vue framework evidence. A dependency declaration does not verify runtime use.
