---
type: C4 Component
title: Browser workspace management
status: stable
tags:
  - workspaces
  - server
groma:
  id: setup
  parent: devkit-md
  code:
    - scanner: typescript
      file: src/features/workspaces/services/setup.ts
  color: pink
  icon: settings
---

The loopback management API lists workspaces under the authorized data parent and validates checkouts against the source directory. It delegates verified import and registry changes to external storage services. The browser server replaces project mounts and retires old connections when the active workspace changes.
