---
id: DEV-41
title: Verify same-session continuity evidence
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T23:39:04Z'
updated_date: '2027-01-01T00:06:36Z'
field_updated_at:
  content: '2027-01-01T00:06:36.202Z'
  status: '2027-01-01T00:06:36.202Z'
labels: []
dependencies: []
ordinal: 743000
workflow_history:
  - at: '2026-12-31T23:39:06Z'
    status: In Progress
  - at: '2026-12-31T23:45:37Z'
    checked: {ac: [1, 2]}
  - at: '2027-01-01T00:06:36Z'
    from: In Progress
    status: Done
    checked: {ac: [3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Prevent self-attested reuse of nonportable Task Continuity evidence across processes. Preserve explicit review, portable evidence and all existing checks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reproduce the flag-only bypass and reject unobserved checks at review and close.
- [x] #2 Allow a live CLI session to perform and review its own checks with exact checkpoint and scope binding.
- [x] #3 Verify fresh sessions, invalidation, partial reruns and compiled behavior. Document limitations.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce using independent Core instances. Bind observed successes to live execution and checkpoint lineage. Verify L3 and compiled CLI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced on b3d71ce. A fresh Core with the flag successfully wrote a review it had not earned (1 failing regression). Implemented in-memory observations tied to exact checkpoint digests and controlled CLI sessions. Focused Core, partial rerun, CLI and permission tests passed. Independent review found owner replacement and interruption during close. Pinned the original Context and checked cancellation under the publication lock. Both new regressions passed. L3 profile, final checks and compiled smoke pending.

Windows x64, Bun 1.5.0 at b3d71ce plus scoped diff. PASS bun run check (198 infos), bun run check:types (8332 files plus engine and boundaries), bun run build, dist/devkit.exe 1.1.0 session help and smoke for live build, replay denial at review and close, unchanged pointer and portable verified test across processes. All six new cases passed in both platform runs. PASS six documentation links and unchanged generated block. Manual branch and diff review, cccc and codehygiene unavailable. Updated Unreleased. No Linux or macOS run.

L3 Windows bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1. Both single runs FAIL 727 pass, 34 skip and one rename EPERM each, first in stable-read setup and then status-callback title move. Isolated stable-read first hit EBUSY and fixture timeouts (8 pass, 9 fail), then 17 passed on short TEMP with Git timings. Both affected files together on short TEMP without trace PASS 29/29 with identical test flags. Compared JUnit file, class, line and name for both full runs and replacement files. Combined 42 files, 728 passed, 34 skipped, no unresolved cases. Same bundle 5b35c1c838a7. No single clean profile. Intermittent Windows file contention remains unexplained in unchanged storage code. No changes to tests outside Continuity or timeout settings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bound nonportable check use to the running session and exact checkpoint chain. Added a scoped continuity session command and read-only rerun guidance. Existing evidence and explicit acceptance rules remain in force. Undeclared inputs still require inspection.
<!-- SECTION:FINAL_SUMMARY:END -->
