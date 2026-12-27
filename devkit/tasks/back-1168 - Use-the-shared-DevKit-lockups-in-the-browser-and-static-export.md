---
id: BACK-1168
title: Use the shared DevKit lockups in the browser and static export
status: Done
assignee:
  - '@codex'
created_date: '2026-12-27T19:07:39Z'
updated_date: '2026-12-27T19:10:04Z'
field_updated_at:
  status: '2026-12-27T19:10:04.493Z'
  content: '2026-12-27T19:10:04.494Z'
labels: []
dependencies: []
ordinal: 706000
workflow_history:
  - at: '2026-12-27T19:07:40Z'
    status: In Progress
  - at: '2026-12-27T19:10:04Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the inline document icon and old wordmark with the themed DevKit assets.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Use the two shared SVGs with the app theme
- [x] #2 Preserve Overview navigation and compact sidebar behavior
- [x] #3 Verify the compiled browser and static export
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Embedded both shared SVGs in the browser. Verified theme switching and Overview navigation, 14 browser tests, lint, type checks, compiled smoke checks and both exact SVGs in the static export.
<!-- SECTION:FINAL_SUMMARY:END -->
