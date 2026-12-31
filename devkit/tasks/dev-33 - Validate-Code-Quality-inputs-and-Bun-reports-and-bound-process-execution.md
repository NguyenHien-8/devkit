---
id: DEV-33
title: Validate Code Quality inputs and Bun reports and bound process execution
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T12:20:49Z'
updated_date: '2026-12-31T12:38:53Z'
field_updated_at:
  content: '2026-12-31T12:38:53.347Z'
  status: '2026-12-31T12:38:04.657Z'
labels: []
dependencies: []
ordinal: 735000
workflow_history:
  - at: '2026-12-31T12:20:52Z'
    status: In Progress
  - at: '2026-12-31T12:38:04Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow up DEV-30 on hidden Git changes, indirect inputs, false-positive Bun evidence, process limits and scanner discovery.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Hidden source changes and uncertain dependency inputs prevent unsafe reuse
- [x] #2 JUnit confirms executed tests and selected files while preserving platform skips
- [x] #3 Bound execution time and output, cancel safely and kill Windows jobs on close
- [x] #4 Discover scanner upgrade regressions in full and verify affected gates
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce evidence gaps, harden input and execution boundaries, validate native reports and exercise discovery, failure paths and compiled CLI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows x64, local main 9a40841712a7c90c4e7076bcb55300ef6104bce3 plus DEV-33 changes. RED before implementation included five failing quality cases (empty execution, Git flags, indirect inputs, output/deadline and incomplete summaries) and missing upgrade discovery in the profile test. Initial type check rejected unknown config values. Added shape checks. Dogfooding exposed empty package entrypoints resolved as directories. Ignore empty entries and fingerprint default type declarations. Independent review findings on report scope, input monitoring and cancellation addressed. Self-reviewed source paths, read-only Git flags, Windows cleanup, test boundaries and scoped diff. cccc and codehygiene unavailable, inspected manually. Unreleased entry and CLI guidance updated.

PASS bun run check (698 files, 169 infos), check:types (8325 files plus engine tsc and module checks), test:tooling (18), update-nix:ci (unchanged, npm DEP0190 warning), build (Windows x64 v1.1.0). PASS bun test --isolate --timeout=10000 for cli-quality, quality-reports and scanner-upgrades (31), offline-mode (3). After final dependency-entry correction reran all 22 CLI cases with fresh bundle and matched 8 native Bun JUnit case names and totals with dist/devkit.exe quality test --allow-execution --file tests/unit/quality-reports.test.ts --json. Source quality test for scanner-upgrades passed. Dirty checkout with installed dependencies correctly refused reuse. Windows job worker terminated on owner exit without explicit close. PASS changed documentation links, protected blocks and git diff --check. NOT_RUN entire full suite, other OS targets and remote CI. Local changes only, publication not authorized for this task.

The maintainer subsequently authorized commit and push of DEV-33 to origin/main.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fingerprint hidden Git edits, dependency entrypoints, chained configuration and selected executables. Decline reuse on uncertain inputs. Validate each native Bun JUnit report against test selection and terminal totals. Bound runtime and captured bytes, enforce Windows job cleanup and include scanner upgrades in full discovery.
<!-- SECTION:FINAL_SUMMARY:END -->
