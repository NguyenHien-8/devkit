---
type: C4 Component
title: Task motion
status: stable
groma:
  id: task-motion
  parent: web-ui
  code:
    - scanner: typescript
      file: src/web/lib/task-motion.ts
    - scanner: react
      file: src/web/components/TaskMotion.tsx
    - scanner: typescript
      file: src/web/components/TaskMotion.tsx
      symbol: TaskMotion
description: Animates task moves across statuses
---

The browser tracks task positions across status changes and animates the transition between the old and new layouts.
