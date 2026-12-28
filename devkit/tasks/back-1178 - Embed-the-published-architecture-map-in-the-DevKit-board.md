---
id: BACK-1178
title: Embed the published architecture map in the DevKit board
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T13:47:59Z'
updated_date: '2026-12-28T13:56:42Z'
field_updated_at:
  status: '2026-12-28T13:56:42.445Z'
  content: '2026-12-28T13:56:42.445Z'
labels: []
dependencies: []
ordinal: 716000
workflow_history:
  - at: '2026-12-28T13:48:00Z'
    status: In Progress
  - at: '2026-12-28T13:56:42Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Unify Pages and live architecture navigation, task links and theme. Keep the standalone URL and one README button.
<!-- SECTION:DESCRIPTION:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Published boards opt into a relative map. Reused the engine renderer and task adapter. Checked light and dark static pages in Chrome, opened BACK-260 from the task bar, ran scoped web, engine, server and CLI tests, type checks, lint and Windows build.
<!-- SECTION:NOTES:END -->
