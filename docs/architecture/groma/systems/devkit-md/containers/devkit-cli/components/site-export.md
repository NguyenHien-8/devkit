---
type: C4 Component
title: Site export
status: stable
tags:
  - server
groma:
  id: site-export
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/export/services/browser-export-assets.ts
      symbol: copyBrowserAttachments
    - scanner: typescript
      file: src/features/export/services/committed-browser.ts
    - scanner: typescript
      file: shared/publication.ts
    - scanner: typescript
      file: src/features/export/services/browser-export.ts
  color: orange
  icon: upload
description: Publishes the project as a read-only website
---

`devkit browser export <directory>` writes the web app as static files, together with a snapshot of the chosen tasks, documents, decisions and milestones. Active drafts require explicit inclusion, archived records are left out, and links are kept only to records that are published. It copies the attachments the records use, refuses to replace an `index.html` that is not an earlier export, and swaps in the new page only after its files are in place. The site needs no server and cannot change the project.

With `--revision` the exporter opens committed project data in isolation, resolves explicitly selected members, stages a complete site and seals its asset checksums in `publication.json`. Pages verifies the manifest at the requested commit. The embedded map follows the Browser’s update cycle and receives task pins only after its boot data matches.

With `--architecture-map`, the snapshot stores a relative path to a separately published map. The board and map must share an origin. GitHub Pages publishes both directories and keeps the map accessible on its own.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/export/services/browser-export.ts](../../../../../../../../src/features/export/services/browser-export.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Reads the project | In-process call |
| [src/features/export/services/browser-export.ts](../../../../../../../../src/features/export/services/browser-export.ts) | [src/features/export/web/lib/browser-snapshot.ts](../../../../../../../../src/features/export/web/lib/browser-snapshot.ts) | Embeds the snapshot | JSON |
| [src/features/export/services/browser-export.ts](../../../../../../../../src/features/export/services/browser-export.ts) | [src/app/web/main.tsx](../../../../../../../../src/app/web/main.tsx) | Packages the web app | Bun build |
