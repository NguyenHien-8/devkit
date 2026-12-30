---
type: C4 Container
title: Web UI
status: stable
tags:
  - web
groma:
  id: web-ui
  parent: devkit-md
  technology: React, React Router, Tailwind CSS
  color: orange
  icon: browser
description: Browser app for tasks, milestones, documentation, architecture and settings
---

The React application shares navigation, search, project selection and theme across pages. It reads and edits project records over HTTP and receives updates over WebSocket. The Architecture page embeds the map on the same origin and exchanges task navigation with the renderer. A read-only project snapshot can also be exported.
