---
id: DEV-26
title: Standardize DevKit task tracking and main-branch delivery
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T04:30:25Z'
updated_date: '2026-12-31T04:36:58Z'
field_updated_at:
  content: '2026-12-31T04:36:58.077Z'
  status: '2026-12-31T04:36:58.077Z'
labels: []
dependencies: []
ordinal: 728000
workflow_history:
  - at: '2026-12-31T04:30:27Z'
    status: In Progress
  - at: '2026-12-31T04:36:57Z'
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
  - at: '2026-12-31T04:36:58Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Require native task tracking for authorized DevKit repository implementation and deliver verified changes on main. Preserve product defaults, release controls and retained history.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The 25 retained tasks resolve as DEV-1 through DEV-25 with their original content and metadata.
- [x] #2 The native allocator assigns DEV-26 to this work without collisions.
- [x] #3 Repository instructions agree on task ownership, proportional review and verified main delivery.
- [x] #4 Affected record consumers, type checks, lint and Windows build pass.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Check retained tasks and references, rekey under the allocation lock, verify native allocation, align repository instructions, then test and compare records against the reviewed commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Searched the existing board and found no reusable task or blocking dependencies. After rekeying, Core reported DEV-26 as next.

Git detects 25 renames with only the ID line changed. No live dependency, parent or link required rewriting. Native search found DEV-26, MCP and Architecture returned all 26 IDs and allocation advanced to DEV-27. Passed 227 scoped tests and 89 Browser tests, bun run check:types, bun run check (89 informational diagnostics), Windows x64 build and compiled smoke including Architecture export. No Unreleased entry because only repository guidance and internal task identities changed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Standardized this repository on native DevKit Tasks and direct verified delivery to main. Preserved retained task history under DEV-1 through DEV-25 and confirmed native allocation for DEV-26. Product defaults and release safeguards are unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
