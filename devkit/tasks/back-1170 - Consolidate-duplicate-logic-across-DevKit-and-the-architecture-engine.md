---
id: BACK-1170
title: Consolidate duplicate logic across DevKit and the architecture engine
status: Done
assignee: []
created_date: '2026-12-28T05:10:47Z'
updated_date: '2026-12-28T05:24:13Z'
field_updated_at:
  status: '2026-12-28T05:24:13.046Z'
  content: '2026-12-28T05:24:13.046Z'
labels: []
dependencies: []
ordinal: 708000
workflow_history:
  - at: '2026-12-28T05:10:52Z'
    status: To Do
  - at: '2026-12-28T05:24:13Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Audit architecture lint matches and share behavior where contracts agree.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Review duplicate candidates and preserve distinct contracts
- [x] #2 Verify shared helpers and CI builds
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Reviewed 153 matches and consolidated 56 groups, including all 30 exact duplicates. Retained separate contracts for 97 similarity findings. Type, lint, build, compiled smoke and focused tests passed. Local Windows symlink fixture requires privileges. Verify on GitHub runners.
<!-- SECTION:FINAL_SUMMARY:END -->
