---
id: BACK-1175
title: Clean embedded architecture sources and restore background scanner refresh
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T11:55:51Z'
updated_date: '2026-12-28T12:06:28Z'
field_updated_at:
  status: '2026-12-28T12:06:28.242Z'
  content: '2026-12-28T12:06:28.243Z'
labels: []
dependencies: []
ordinal: 713000
workflow_history:
  - at: '2026-12-28T11:55:52Z'
    status: In Progress
  - at: '2026-12-28T12:06:28Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Verify local upstream copies, remove obsolete standalone code, reconnect opt-in updates and check architecture module reachability.
<!-- SECTION:DESCRIPTION:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The ignored upstream copies were already absent. Removed three standalone modules and unused tooling, regenerated locks, added reachability checks and restored opt-in background npm refresh for one-shot project scans. Windows engine tests 148 passed, two Unix-only skips. Native smoke, bundle and binary registry checks, typecheck and lint passed. No OKF drift. Architecture lint reports 97 candidate groups vs 98 at 5f0f365, only the old welcome group disappeared.
<!-- SECTION:NOTES:END -->
