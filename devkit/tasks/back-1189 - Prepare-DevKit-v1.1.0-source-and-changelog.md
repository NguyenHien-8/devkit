---
id: BACK-1189
title: Prepare DevKit v1.1.0 source and changelog
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T07:29:26Z'
updated_date: '2026-12-29T07:31:40Z'
field_updated_at:
  status: '2026-12-29T07:31:40.177Z'
  content: '2026-12-29T07:31:40.178Z'
labels: []
dependencies: []
modified_files:
  - package.json
  - CHANGELOG.md
  - CONTRIBUTING.md
  - README.md
  - docs/changelogs/CHANGELOG_V1.md
  - docs/guides/CLI-INSTRUCTIONS.md
ordinal: 727000
workflow_history:
  - at: '2026-12-29T07:29:28Z'
    status: In Progress
  - at: '2026-12-29T07:31:40Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update the DevKit product version and corresponding documentation without publishing or changing independently versioned contracts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Source CLI and standalone build both report 1.1.0.
- [x] #2 The v1.1.0 changelog section can be extracted, with v1.0.0 history intact.
- [x] #3 Keep existing data, engine and scanner versions and tags unchanged.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the package version command without tagging. Update user documentation and release notes, then check the CLI, compiled build and version safeguards before pushing main.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Set DevKit to 1.1.0 with npm version and automatic tagging disabled. Updated the changelog and examples. Source, launcher, npm dry run and standalone Windows x64 executable report 1.1.0. Type checks, lint, smoke, seven release/workflow tests and eight launcher tests passed with fifteen platform skips. Verified release note extraction, mismatch rejection and unchanged v1.0.0 history. No release or tag created.
<!-- SECTION:FINAL_SUMMARY:END -->
