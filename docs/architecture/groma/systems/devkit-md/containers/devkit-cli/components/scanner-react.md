---
type: C4 Component
title: "React scanner"
status: stable
groma:
  id: scanner-react
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/build.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/src/evidence.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/src/functions.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/src/http.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/src/index.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/src/project.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/src/routes.ts
    - scanner: typescript
      file: engines/groma/plugins/scanners/react/src/scan.ts
---

Complementary React framework evidence. A dependency declaration does not verify runtime use.
