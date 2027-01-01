---
id: DEV-68
title: Unify coverage measurements and ingest seven native report formats
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T21:04:27Z'
updated_date: '2027-01-01T21:23:34Z'
field_updated_at:
  content: '2027-01-01T21:23:34.904Z'
  status: '2027-01-01T21:23:34.904Z'
labels: []
milestone: m-3
devkit_specification: .::spec-7#91b55450-b265-4efb-a541-ccf1f51a919b
dependencies: []
ordinal: 770000
workflow_history:
  - at: '2027-01-01T21:04:28Z'
    status: In Progress
  - at: '2027-01-01T21:22:20Z'
    checked: {ac: [1, 2]}
  - at: '2027-01-01T21:23:34Z'
    from: In Progress
    status: Done
    checked: {ac: [3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plan 2 extends the existing coverage feature without new runners or hosted services.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Detect and normalize seven bounded formats using real offline fixtures.
- [x] #2 Preserve native units, non-line data, provenance, scope and existing gates.
- [x] #3 Verify imports, exports, CI integration, performance and independent review.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Confirm the Task goal, acceptance criteria and applicable quality gates
- [x] #2 Record evidence, limitations and required reviews and reconcile any active checkpoint
- [x] #3 Inspect the scoped diff, preserved behavior, documentation and changelog impact
- [x] #4 Assess actionable dogfooding findings and confirm all mandatory completion criteria in docs/development/rules/verification.md
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inspect producers and fixtures. Implement reader registry and model. Integrate imports and aggregation. Verify and deliver.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Generated seven producer reports outside the checkout using Bun 1.5.0, coverage.py 7.18.1, Istanbul 6.0.3, JaCoCo 0.8.13, Go 1.26.2 and LLVM 23.1.1. Offline CLI fixture PASS for deterministic explicit and auto import, projection refusal and Git ownership. Independent review found anonymous overlap, empty rows, scope eligibility, duplicate regions, class reconciliation and expanded-string risks. Addressed in readers, native validation and aggregation, with focused regressions.

Windows x64, Bun 1.5.0 at 7902d7f8 plus scoped edits. PASS affected platform contracts 122 and one OS skip, then 8 format cases after stricter validations and 33 affected cases after DA optimization. Node/V8 tooling 27 PASS, final campaign replay 2 PASS, including withheld aggregate-only tooling. Replayed 163 DEV-67 scanner LCOV records in 296 ms, peak process RSS 148864 KiB. Native tooling LCOV yielded five files and 486 lines. PASS bun run check and Quality focused 3 verified, no reuse, including check:types and 11 tests with 645 of 1407 lines in that invocation. Nonportable installed dependencies, ignored paths and project script. Compared 200000 DA lines from one synthetic source in three Bun reads with GC between samples. DEV-67 89/82/75 ms peak RSS 79224 KiB. First refactor 107/100/92 ms, then one-pass DA parsing 68/63/57 ms peak RSS 85708 KiB. Isolated observations, no universal speed or memory claim.

PASS managed build and compiled build smoke v1.1.0, SHA-256 2c2b587cc31d63a651654479ff8578d8a6c871ad51b3b93363f5a630866caeee. Compiled and source JSON deeply equal for seven native reports, 14 of 17 identifiable lines, five files measured by line and two by other metrics. LCOV projection and refusal after digest mismatch passed. Independent L3 review and scoped self-review complete. Updated CLI, technical reference, map, fixtures and Unreleased. BLOCKED optional cccc and codehygiene unavailable, reviewed changes manually. NOT_RUN full unrelated suites, Linux, macOS and hosted CI. Only the documented dialects are qualified locally. No remaining blocking findings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Coverage model v1 retains native observations and counters. Seven statically registered readers support content detection and explicit selection. Anonymous counters remain inspectable without qualifying line gates. Import retains existing source, owner, revision and evidence restrictions.
<!-- SECTION:FINAL_SUMMARY:END -->
