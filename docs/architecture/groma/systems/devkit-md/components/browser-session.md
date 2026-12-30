---
type: C4 Component
title: Browser session
status: stable
tags:
  - web
  - workspaces
groma:
  id: browser-session
  parent: devkit-md
  code:
    - scanner: typescript
      file: src/shared/web/lib/browser-session.ts
  color: orange
  icon: browser
---

Each live browser document keeps the workspace session it opened. API calls and subscriptions carry this identity. A stale document must reload Projects after a switch or replacement. Static exports use their embedded snapshot.
