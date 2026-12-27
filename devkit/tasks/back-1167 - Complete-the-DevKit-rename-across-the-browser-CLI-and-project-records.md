---
id: BACK-1167
title: Complete the DevKit rename across the browser, CLI and project records
status: Done
assignee:
  - '@codex'
created_date: '2026-12-27T16:04:48Z'
updated_date: '2026-12-27T16:19:14Z'
field_updated_at:
  status: '2026-12-27T16:19:14.958Z'
  content: '2026-12-27T16:19:14.958Z'
labels: []
dependencies: []
type: chore
ordinal: 705000
workflow_history:
  - at: '2026-12-27T16:04:52Z'
    status: In Progress
  - at: '2026-12-27T16:19:14Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use a consistent DevKit name across source, localizations, docs and filenames.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser and server use devkitDirectory and devkitDirectorySource. Existing setup requests and project configuration still work.
- [x] #2 Groma integration maps devkitId to the original Groma keys.
- [x] #3 Rename project references and paths while preserving record IDs and upstream issue history.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Check the Groma contract, test the new API names, migrate records with project locks, audit remaining references, and build.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Aligned browser setup, localization, internal Groma links, statistics and shell completions with DevKit. Migrated 720 project records and renamed 82 files, retaining every existing record ID and upstream reference. Verified type checks, lint, build, compiled smoke tests and browser export. Across 20 test files, 337 tests passed including isolated reruns and one existing Windows skip.
<!-- SECTION:FINAL_SUMMARY:END -->
