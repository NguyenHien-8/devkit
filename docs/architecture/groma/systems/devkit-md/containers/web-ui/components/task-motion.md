---
type: C4 Component
title: Task motion
status: stable
tags:
  - web
  - controls
groma:
  id: task-motion
  parent: web-ui
  code:
    - scanner: react
      file: src/features/tasks/web/components/TaskMotion.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskMotion.tsx
      symbol: TaskMotion
    - scanner: typescript
      file: src/features/tasks/web/lib/task-motion.ts
  color: pink
  icon: motion
description: Animates task moves across statuses
---

The browser tracks task positions across status changes and animates the transition between the old and new layouts.
