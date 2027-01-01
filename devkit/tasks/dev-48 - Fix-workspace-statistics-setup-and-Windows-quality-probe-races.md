---
id: DEV-48
title: Fix workspace statistics setup and Windows quality probe races
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T03:22:57Z'
updated_date: '2027-01-01T03:35:12Z'
field_updated_at:
  content: '2027-01-01T03:35:12.516Z'
  status: '2027-01-01T03:35:12.516Z'
labels: []
dependencies: []
type: bug
ordinal: 750000
workflow_history:
  - at: '2027-01-01T03:23:00Z'
    status: In Progress
  - at: '2027-01-01T03:35:12Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Resolve Ubuntu and Windows failures in Actions run 53080484851 at c644c75. Preserve owner validation, evidence rules and process cleanup.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Use registered group storage and verify retained statistics through disconnect and detach.
- [x] #2 Handle fast Windows commands while rejecting unsupervised live processes and retaining exit status and diagnostics.
- [x] #3 Verify the affected suites and local checks before delivery without monitoring CI after push.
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
Trace each log through its caller, reproduce with isolated fixtures, fix the causal boundaries and verify both positive and negative cases.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ubuntu job 164368813253 reproduced at cli-and-workspace-statistics.test.ts:494 with Bun 1.5.0 on Windows. Windows job 164368812800 failed before a version result, despite a completed Git revision and a passing job-close control. The isolated opaque installation case passed locally. Investigate child termination before job assignment.

DevKit Development — the statistics fixture still targeted v1 scopes/<id> in a new hierarchical workspace. The failure preceded disconnect. Use ownerPath, leaving storageOwner and all assertions intact. PASS all 5 statistics cases (86 assertions) on Windows with the fresh CI bundle.

DevKit Product — at c644c75, the report had a Git revision and input fingerprint but no probe or version. A native wait on a real bun --version child reproduced the exact supervision error before Bun delivered exit. Distinguish attached, confirmed exited and failed using a zero-time wait on the same handle. The new test failed before the fix and passed after. PASS 10 fast nonzero exits with code 23 and stderr preserved. An injected inaccessible PID with a live worker was rejected and the worker reaped (signal exit, confirmed by PID check).

Windows x64, Bun 1.5.0, base c644c75 with scoped edits. PASS bun run check (707 files, 204 informational findings), bun run check:types (8334 files plus engine checks), CI CLI bundle and bun run build to an isolated output. Native devkit.exe 1.1.0 quality test --allow-execution --file tests/unit/quality-reports.test.ts --json passed 10, verified true, reusable false as expected for dirty inputs, ignored paths and installed dependencies. Added the Windows fix to Unreleased.

PASS Windows CI platform profile (fresh bundle, --parallel=1 --isolate --timeout=10000 --max-concurrency=1, JUnit), 753 passed, 34 skipped, 0 failed in 42 files. Both the original opaque installation test and the new native exit case passed, as did job cleanup, cancellation and output limits. Manual scoped review and git diff --check passed. No storage validation, workflow, timeout or test exclusions changed. NOT_RUN Ubuntu full profile, other OS targets or post-push CI monitoring. The runner log did not capture native process state, so the Windows cause is inferred from the matching local reproduction.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Resolve the statistics fixture through the registered group path. Distinguish confirmed Windows process exit from a failure to supervise a live child and collect the actual command result. Keep the existing evidence and cleanup rules.
<!-- SECTION:FINAL_SUMMARY:END -->
