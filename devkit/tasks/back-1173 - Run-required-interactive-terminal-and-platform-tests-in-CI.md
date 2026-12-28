---
id: BACK-1173
title: Run required interactive terminal and platform tests in CI
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T09:50:01Z'
updated_date: '2026-12-28T09:52:20Z'
field_updated_at:
  status: '2026-12-28T09:52:20.294Z'
  content: '2026-12-28T09:52:20.294Z'
labels: []
dependencies: []
ordinal: 711000
workflow_history:
  - at: '2026-12-28T09:50:04Z'
    status: In Progress
  - at: '2026-12-28T09:52:20Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Account for Ubuntu skips, require expect and verify source, binary and macOS coverage.
<!-- SECTION:DESCRIPTION:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Require Expect in both Linux jobs. Run the 13 PTY cases in the full JUnit pass and compiled suite. Keep launchd in the macOS platform profile. Type and lint checks passed, 31 draft cases passed on Windows, one Unix lock case deferred to Linux.
<!-- SECTION:NOTES:END -->
