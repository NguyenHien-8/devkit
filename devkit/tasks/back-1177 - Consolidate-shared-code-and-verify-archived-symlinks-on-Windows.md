---
id: BACK-1177
title: Consolidate shared code and verify archived symlinks on Windows
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T13:00:56Z'
updated_date: '2026-12-28T13:09:47Z'
field_updated_at:
  status: '2026-12-28T13:09:47.292Z'
  content: '2026-12-28T13:09:47.292Z'
labels: []
dependencies: []
ordinal: 715000
workflow_history:
  - at: '2026-12-28T13:01:01Z'
    status: In Progress
  - at: '2026-12-28T13:09:47Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Audit tracked source and documentation duplicates and run all four affected symlink tests without skipping them.
<!-- SECTION:DESCRIPTION:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Shared task display, edit fields, TUI panes and completion verification. Kept independent fixtures and license copies. All four archive cases passed with real Windows links in one elevated run. Added Windows coverage. 113 scoped CLI/TUI tests, type checks, lint, build and compiled smoke passed.
<!-- SECTION:NOTES:END -->
