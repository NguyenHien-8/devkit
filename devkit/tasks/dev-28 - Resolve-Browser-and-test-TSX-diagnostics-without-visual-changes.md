---
id: DEV-28
title: Resolve Browser and test TSX diagnostics without visual changes
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T06:55:52Z'
updated_date: '2026-12-31T07:22:36Z'
field_updated_at:
  content: '2026-12-31T07:22:36.116Z'
  status: '2026-12-31T07:22:36.116Z'
labels: []
dependencies: []
ordinal: 730000
workflow_history:
  - at: '2026-12-31T06:55:55Z'
    status: In Progress
  - at: '2026-12-31T07:22:35Z'
    checked: {ac: [1, 2], dod: [1, 2, 3]}
  - at: '2026-12-31T07:22:36Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Clear the separate TSX report introduced by DEV-27. Keep existing lint policy, tests and presentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All 155 TSX files pass Biome without errors or warnings.
- [x] #2 Verify Browser behavior, types and compiled build without weakening coverage.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Separate safe fixes, null safety, effect dependencies and accessible interaction semantics. Check rendered behavior and all Web tests, then build.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Baseline ad9e12f recorded 480 errors and 239 warnings. Kept Biome policy and existing test expectations. Addressed import order and formatting separately from null checks, stable list identity, React effects and accessibility. bun run check:tsx reports 155 files, only 45 informational diagnostics. Web suite passed 344 tests. Full type check caught an optional segmented-control label during final review. Preserve unlabeled groups without widening the named-group contract. Recheck types and Browser controls before delivery.

Final verification passed on Windows x64: bun run check, bun run check:tsx, bun run check:types (8313 files plus engine), bun test --timeout=10000 ./tests/web (344 pass) and 5 focused UI library tests repeated after the optional label correction. bun run build and compiled smoke with Architecture export passed. Chrome comparison of the previous and rebuilt executables on identical isolated records: all 18 screenshots matched exactly across 9 routes at 1440x900 and 390x900 with animations disabled and neutral focus. Manual diff review, no new suppressions. No changelog entry for internal lint cleanup with preserved appearance. Full non-Web suites and other OS builds not run.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Resolved 480 errors and 239 warnings without policy changes. Retained explicit refresh and focus triggers, made fixture failures explicit, and checked layout against the previous build. All 155 TSX files passed with 45 information-level suggestions.
<!-- SECTION:FINAL_SUMMARY:END -->
