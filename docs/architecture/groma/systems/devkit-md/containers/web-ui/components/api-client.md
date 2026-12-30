---
type: C4 Component
title: API client
status: stable
tags:
  - web
  - navigation
groma:
  id: api-client
  parent: web-ui
  code:
    - scanner: typescript
      file: src/features/export/web/lib/browser-snapshot.ts
    - scanner: react
      file: src/shared/web/contexts/BrowserAccessContext.tsx
    - scanner: typescript
      file: src/shared/web/contexts/BrowserAccessContext.tsx
    - scanner: typescript
      file: src/shared/web/lib/api.ts
  technology: fetch, JSON over HTTP
  color: blue
  icon: api
description: Typed client for the local web server's JSON API
---

The one place where the browser calls the server: tasks, search, docs, decisions, milestones, config, statistics, cleanup, duplicate repair and project setup. It turns error responses into typed errors, including identity conflicts the server refuses with HTTP 409, so pages can show a clear message instead of retrying. Pages take the client for their project from a shared context. On an exported site there is no server, and the same context gives them the published snapshot and turns editing off.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | [src/app/api/index.ts](../../../../../../../../src/app/api/index.ts) | Calls the JSON API | HTTP |
| [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | [src/features/search/services/search-service.ts](../../../../../../../../src/features/search/services/search-service.ts) | Searches an exported site | Shared code |
