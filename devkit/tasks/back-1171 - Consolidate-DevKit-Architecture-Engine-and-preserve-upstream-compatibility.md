---
id: BACK-1171
title: Consolidate DevKit Architecture Engine and preserve upstream compatibility
status: Done
assignee: []
created_date: '2026-12-28T06:32:45Z'
updated_date: '2026-12-28T06:56:12Z'
field_updated_at:
  status: '2026-12-28T06:56:12.747Z'
  content: '2026-12-28T06:56:12.747Z'
labels: []
dependencies: []
ordinal: 709000
workflow_history:
  - at: '2026-12-28T06:32:47Z'
    status: To Do
  - at: '2026-12-28T06:56:12Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Unify branding, reader, workspace, task pins and viewer mount. Restore engine tests in CI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Use one embedded engine and project registry
- [x] #2 Verify reader, viewer, task pins and engine tests
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Consolidated the OKF reader, workspace membership, embedded routes and DevKit instructions. Added 25 engine test files and compiled guide checks. The task data read median fell from 572.7 ms to 307.5 ms in 12 paired runs with identical inputs. Windows build, smoke and 140 focused tests passed. Two workspace milestone TUI failures also reproduced on ecaf1ca on Windows.
<!-- SECTION:FINAL_SUMMARY:END -->
