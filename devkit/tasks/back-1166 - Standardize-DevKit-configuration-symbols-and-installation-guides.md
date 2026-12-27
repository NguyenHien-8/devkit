---
id: BACK-1166
title: Standardize DevKit configuration, symbols and installation guides
status: Done
assignee:
  - '@codex'
created_date: '2026-12-27T15:35:02Z'
updated_date: '2026-12-27T15:45:32Z'
field_updated_at:
  status: '2026-12-27T15:40:09.813Z'
  content: '2026-12-27T15:45:32.602Z'
labels: []
dependencies: []
type: enhancement
ordinal: 704000
workflow_history:
  - at: '2026-12-27T15:35:06Z'
    status: In Progress
  - at: '2026-12-27T15:40:09Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
  - at: '2026-12-27T15:45:31Z'
    unchecked: {dod: [3]}
  - at: '2026-12-27T15:45:32Z'
    checked: {dod: [3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Align the TypeScript symbols, YAML keys, flake and public installation instructions with DevKit.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Existing YAML keys remain readable and saves use the new names.
- [x] #2 Rename TypeScript symbols without renumbering existing tasks.
- [x] #3 Expose the devkit Nix package and document standalone installation, live pages and the optional DEV prefix.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the TypeScript language service for symbol renames, test legacy and mixed YAML, then update packaging and guides.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Renamed TypeScript symbols with the language service and retained browser initialization wire fields. Old YAML keys are read and converted on save. New keys win conflicts. Updated Nix outputs and installation guides. Type checks, Biome, 55 focused tests and the compiled CLI creating DEV-1 passed.
<!-- SECTION:FINAL_SUMMARY:END -->
