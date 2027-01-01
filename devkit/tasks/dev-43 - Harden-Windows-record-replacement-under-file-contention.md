---
id: DEV-43
title: Harden Windows record replacement under file contention
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T00:13:30Z'
updated_date: '2027-01-01T00:46:05Z'
field_updated_at:
  content: '2027-01-01T00:46:05.427Z'
  status: '2027-01-01T00:46:05.426Z'
labels: []
dependencies: []
ordinal: 745000
workflow_history:
  - at: '2027-01-01T00:13:32Z'
    status: In Progress
  - at: '2027-01-01T00:24:38Z'
    checked: {ac: [1]}
  - at: '2027-01-01T00:46:05Z'
    from: In Progress
    status: Done
    checked: {ac: [2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Investigate intermittent EPERM during in-place saves and title moves on Windows from DEV-36 and DEV-41. Preserve atomic publication and timeouts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reproduce the rename failure under controlled Windows handles and distinguish temporary contention from persistent errors.
- [x] #2 Publish valid saves and title edits safely under transient contention. Preserve revision, checkout, rollback and lock safeguards.
- [x] #3 Prove regressions and controls with Windows tests, L3 profile and compiled build without relaxing checks.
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
Instrument disposable files, exercise real share modes, isolate the failed replacement path, then verify atomicity and failure handling.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DEV-36 and DEV-41 had intermittent Windows rename EPERM, unlike npm mkdir under a protected prefix in Stack Overflow 34600932. Verified on Windows x64 Bun 1.5.0, df17a1d. Real CreateFileW readers without FILE_SHARE_DELETE reproduced EPERM on the destination, EBUSY on staging and a failed rollback. When the blocker left but an ordinary shared reader remained, plain retries still failed after 1595 ms because FileRenameInfoEx ran only once. Title moves opted out of guarded retries. Three new failures before correction, all three passed after. No evidence identifies which process held the historical files.

Independent review identified rollback and cleanup risks if another writer replaced either directory entry. Reproduced both. Added identity checks and recovery guidance. Atomic suite passed 31/31 before final staging guard tightening. Windows platform validation in progress with unchanged timeouts.

L3 final Windows x64 Bun 1.5.0 at df17a1d plus scoped changes. PASS bun run check (198 infos), bun run check:types (8332 files and Engine module checks), bun run build and compiled 1.1.0 smoke with an external CLI process writing against two real Windows readers, checking old bytes, updated record, title and cleanup. PASS independent follow-up and scoped review. cccc and codehygiene unavailable, reviewed manually. Updated Unreleased. NOT_RUN Linux, macOS or unrelated full suites.

DevKit Product. Shared contention mechanism confirmed with controlled handles. Use guarded native replacement on retries including title changes. All seven Windows regressions passed, including persistent denial, rollback and substituted files. DevKit Development. Initial platform run FAIL with CLI pipe timeouts and cleanup, slow stable-read setup and an extra worktree refresh. Build and typecheck overlapped that run. A load contribution is plausible but unproven. Avoid overlapping resource-heavy checks with timing-sensitive suites. PASS standalone bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 --reporter=junit with unchanged bundle dafb22d0, 735 passed, 34 skipped, 0 failed across 42 files including both DEV-41 regressions. PASS bun test --isolate for core-records-lifecycle, workspace-records and config-watcher (48 passed). No timeouts or existing assertions changed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Hardened Windows atomic record replacement for transient file sharing conflicts. Revalidate staging, record and checkout ownership and preserve external replacements during cleanup or rollback. Permanent locks and permission denials still fail. The process behind historic failures is unknown.
<!-- SECTION:FINAL_SUMMARY:END -->
