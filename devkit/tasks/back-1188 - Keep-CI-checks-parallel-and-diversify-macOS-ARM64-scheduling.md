---
id: BACK-1188
title: Keep CI checks parallel and diversify macOS ARM64 scheduling
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T07:17:17Z'
updated_date: '2026-12-29T07:24:23Z'
field_updated_at:
  status: '2026-12-29T07:24:23.265Z'
  content: '2026-12-29T07:24:23.265Z'
labels: []
dependencies: []
modified_files:
  - .gitattributes
  - .github/workflows/ci.yml
  - docs/development/DEVELOPMENT.md
  - scripts/ci/prepare-tests.sh
  - scripts/ci/tests/ci-matrix.test.cjs
ordinal: 726000
workflow_history:
  - at: '2026-12-29T07:17:18Z'
    status: In Progress
  - at: '2026-12-29T07:24:23Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
GitHub could not allocate a hosted Apple Silicon runner in run 52467373776 attempt 1. Also make the original CI file directly lintable with actionlint.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Run all four Linux preflight checks concurrently and fail on any failed check without parallel YAML.
- [x] #2 Use supported native Apple Silicon labels without bypassing platform tests, smoke, signing or result uploads.
- [x] #3 Validate the actual workflow with actionlint and exercise parallel success and failure paths.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Compare runner annotations with job steps. Replace the unsupported syntax, check native runner selection, verify and push main.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Run 52467373776 attempt 1 failed to acquire hosted Apple Silicon capacity before any step started. CI now requests macos-15 first and macos-latest on rerun. Replaced the parallel YAML group with four concurrent Bash processes checked individually. Preserved the six targets, strict trust, lock, platform and signing checks. Verified actionlint 1.7.12 on CI and release, ShellCheck, 18 failure and concurrency cases, 30 scheduling cases, both bundle profiles, 13 tooling tests and 679 platform tests with one macOS skip. Hosted capacity is external. The separate Pages queue remains unsupported in this actionlint version.
<!-- SECTION:FINAL_SUMMARY:END -->
