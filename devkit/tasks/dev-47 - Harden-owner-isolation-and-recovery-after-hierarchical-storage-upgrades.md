---
id: DEV-47
title: Harden owner isolation and recovery after hierarchical storage upgrades
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T02:48:13Z'
updated_date: '2027-01-01T03:10:29Z'
field_updated_at:
  status: '2027-01-01T03:10:29.582Z'
  assignee: '2027-01-01T02:48:30.324Z'
  content: '2027-01-01T03:10:29.582Z'
labels: []
dependencies:
  - DEV-46
ordinal: 749000
workflow_history:
  - at: '2027-01-01T02:48:14Z'
    status: To Do
  - at: '2027-01-01T02:48:30Z'
    from: To Do
    status: In Progress
  - at: '2027-01-01T03:02:50Z'
    checked: {ac: [1, 2, 3]}
  - at: '2027-01-01T03:10:29Z'
    from: In Progress
    status: Done
    checked: {ac: [4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review DEV-46 on e1de24e. Correct verified hierarchical storage, journal and checkpoint migration and execution defects. Use disposable fixtures only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Validate the complete move plan and reject unsafe or inconsistent recovery without modifying live records.
- [x] #2 Preserve verified Task history and bindings across migration, rejecting stale contexts and identity conflicts.
- [x] #3 Enforce current owner isolation and controlled check lifecycle across hierarchy changes.
- [x] #4 Record L3 regression evidence, review and compiled smoke checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
- [x] #4 Assess dogfooding findings under docs/development/rules/verification.md#dogfooding-and-continuous-improvement
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce failure paths with isolated Windows fixtures. Validate transaction topology and physical ownership, migration provenance and lease handling. Run L3 profile, independent review, focused tests, build and smoke checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Confirmed six defects at e1de24e, Windows x64 Bun 1.5.0 isolated red run 0/6. Incomplete recovery journal could discard the only move receipt. Collision detection skipped nested destination content. A workspace checkpoint session survived the layout change. Archived Tasks blocked family import. Detached checkout file reads reused stale handles. Scope lock failure returned before the managed child stopped. Reproductions plus interrupted recovery passed 7/7 after first corrections.

Independent L3 review identified omitted detached owners, a Task edit surviving a migration preview and a stale Browser mount. Confirmed on isolated Windows fixtures (0/2, then stale API returned 200). Verified corrections with 10/10 focused cases and 65 assertions, including previous pointer substitution, missing rollback parent, invalid MCP grants and HTTP 409 after detach or restore. Reused the validated owner root in a closure to address TS2345 from the first type check.

L3 Windows x64, Bun 1.5.0. PASS bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 with JUnit (752 pass, 34 skip, 0 failures, 42 files). PASS bun test --isolate on server-workspace, server-workspace-records and workspace-records (47/47). PASS bun run check (707 files, 204 informational diagnostics), check:types (Core, Engine tsc and modules), build and dist/devkit.exe smoke (v1.1.0, isolated v1 preview and upgrade, nested membership, stale import refused without creating the target, preserved snapshots and drift, four continuity roots and untouched source). NOT_RUN other OS and unrelated full suites. cccc and codehygiene unavailable. Reviewed scoped diff, updated the guides and Unreleased.

Dogfooding finding applicable to DevKit Product and Development. Loss of the owner lease could leave managed verification running because only the execution lock cancelled the child. Propagated cancellation and drained the child. Retain the regression that checks process termination before reconciliation.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Validate complete storage recovery and checkpoint migration before publication. Preserve archived history, reject stale previews and invalidate obsolete owner access. Stop managed verification on owner lock loss. Verified in isolated Windows fixtures and compiled CLI.
<!-- SECTION:FINAL_SUMMARY:END -->
