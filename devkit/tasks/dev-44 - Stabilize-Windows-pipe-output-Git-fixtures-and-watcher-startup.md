---
id: DEV-44
title: Stabilize Windows pipe output, Git fixtures and watcher startup
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T00:49:50Z'
updated_date: '2027-01-01T01:06:38Z'
field_updated_at:
  content: '2027-01-01T01:06:38.372Z'
  status: '2027-01-01T01:06:38.372Z'
labels: []
dependencies: []
ordinal: 746000
workflow_history:
  - at: '2027-01-01T00:49:53Z'
    status: In Progress
  - at: '2027-01-01T01:01:40Z'
    checked: {ac: [1, 2]}
  - at: '2027-01-01T01:05:27Z'
    checked: {ac: [3]}
  - at: '2027-01-01T01:06:38Z'
    from: In Progress
    status: Done
    checked: {ac: [4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Investigate all five failures in the first DEV-43 Windows platform run. Preserve timeouts, real I/O and assertions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bound the delayed pipe fixture work and ensure subprocess settlement on failure.
- [x] #2 Remove repeated stable-read setup costs while preserving independent Git states and all race assertions.
- [x] #3 Prevent watcher bootstrap from causing unrelated full refreshes on Windows. Preserve required startup reconciliation.
- [x] #4 Verify the affected Windows profile and executable without relaxing limits.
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
Compare original timings with controls, isolate each boundary, then exercise real CLI, Git and watcher behavior.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DEV-43 delayed reference plus unread pipe exceeded the shared deadline and left writers alive. Overlap the independent reference with the unread interval and settle both writers on teardown. Both delayed cases passed. A forced stall hit the existing file deadline at 3.026 s with no surviving children or busy directory. Stable-read Git traces fell from 507 starts in 54.64 s (16 pass and a fixture rename EPERM) to 80 in 15.55 s (17 pass, 42 assertions) using independent copies of a real seed. The original README control counted one refresh when crossing watcher startup. Review identified a required catch-up on all platforms. Separate that event from steady-state measurements.

DevKit Development. Resolved the independent review finding by retaining the original Core on every platform. Four watcher-backed measurements now await and assert one task and one content reconciliation before the measured operations. All four passed. Windows x64 Bun 1.5.0 at 5f34aa2 with test-only changes. Affected platform selection via bun test with isolation and unchanged 10000 ms test limit. Worktree 51 pass, 1 skip, 1 FAIL at write-record.ts:113 EPERM on Shared.md. The isolated failed case passed all 9 assertions with GIT_TRACE2_PERF and 123 Git starts. Task watcher 18 pass, 1 skip. Early pipe close 4 pass in addition to the two delayed cases. Retained stable-read and delayed pipe results from this Task. Those fixtures and the one-shot filesystem CLI do not run live watcher startup. The final bundle matches DEV-43 dafb22d0. No runtime diff. The remaining 38 unrelated platform files were not rerun. This is split evidence, not a fresh full-profile pass.

PASS 93 distinct affected tests with 2 platform skips across four files after the isolated control. PASS bun run check (705 files, 198 infos), bun run check:types including Engine earlier in this Task and final bun --check (8332 files) after watcher test changes. Engine inputs unchanged. PASS bun run build for Windows x64 and compiled 1.1.0 create plus UTF-8 task list via pipe in a temporary Git project. Diff reviewed manually (cccc and codehygiene unavailable). No changelog entry for test-only corrections. NOT_RUN other platforms or unrelated suites. DevKit Product finding for consideration outside DEV-44: transient Windows replacement denial also occurred with the unmodified storage path in a non-watching fixture. Like DEV-43 the blocking process is unknown. Capture open handles and sharing flags during a live failure before considering storage changes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Overlap the file reference with the required delayed pipe read and reap both writers. Copy isolated real Git history per stable-read case. Verify the initial watcher reconciliation separately from steady-state reads. No timeout, runtime, discovery or assertion reductions.
<!-- SECTION:FINAL_SUMMARY:END -->
