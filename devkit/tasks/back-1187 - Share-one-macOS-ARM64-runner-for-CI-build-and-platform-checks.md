---
id: BACK-1187
title: Share one macOS ARM64 runner for CI build and platform checks
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T06:43:02Z'
updated_date: '2026-12-29T06:47:33Z'
field_updated_at:
  status: '2026-12-29T06:47:33.048Z'
  content: '2026-12-29T06:47:33.048Z'
labels: []
dependencies: []
modified_files:
  - .github/workflows/ci.yml
  - docs/development/DEVELOPMENT.md
  - scripts/ci/tests/ci-matrix.test.cjs
ordinal: 725000
workflow_history:
  - at: '2026-12-29T06:43:04Z'
    status: In Progress
  - at: '2026-12-29T06:47:33Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
GitHub could not allocate a second hosted macOS ARM64 runner for job 162293264775. Preserve native coverage and require both checks with a single allocation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One macOS ARM64 allocation per CI run executes the unchanged platform suite and native compile, smoke and signing checks.
- [x] #2 Retain all six native targets, full Linux and Windows profiles, JUnit uploads and failure propagation.
- [x] #3 Verify matrix expansion and exercise the shared commands locally.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inspect GitHub annotations and runner timings, consolidate the macOS work, test matrix coverage and verify the commands before pushing main.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Job 162293264775 was never assigned a runner. GitHub reported hosted Apple Silicon capacity constraints. CI now runs the unchanged macOS platform suite and uploads JUnit on the ARM64 build runner, preserving all six native targets. Verified the regression against both matrices, 72 conditional cases, types, lint, 13 tooling tests, Linux x64 build and smoke, and 679 platform tests with one macOS skip. Local macOS execution was unavailable. Hosted capacity remains external.
<!-- SECTION:FINAL_SUMMARY:END -->
