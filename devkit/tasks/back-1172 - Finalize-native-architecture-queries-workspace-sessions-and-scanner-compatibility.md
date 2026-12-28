---
id: BACK-1172
title: >-
  Finalize native architecture queries, workspace sessions and scanner
  compatibility
status: Done
assignee: []
created_date: '2026-12-28T09:12:44Z'
updated_date: '2026-12-28T09:21:28Z'
field_updated_at:
  status: '2026-12-28T09:21:28.631Z'
  content: '2026-12-28T09:21:28.631Z'
labels: []
dependencies: []
ordinal: 710000
workflow_history:
  - at: '2026-12-28T09:12:48Z'
    status: To Do
  - at: '2026-12-28T09:21:28Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Consolidate reference resolution, snapshots, registry, live scanning, version policy, executable tests and upstream sync.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Share project data and scanner lifecycle across views
- [x] #2 Verify compatibility and upstream metadata
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified ownership with the native model and source index, cached guarded snapshots and made explicit workspace membership authoritative. Shared live scanner sessions, pinned host compatibility, added upstream synchronization, six suites, workspace regressions and compiled local scanner/WASM checks. Windows build and 161 scoped checks passed with two platform skips.
<!-- SECTION:FINAL_SUMMARY:END -->
