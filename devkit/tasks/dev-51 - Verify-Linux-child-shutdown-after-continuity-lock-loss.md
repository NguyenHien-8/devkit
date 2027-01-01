---
id: DEV-51
title: Verify Linux child shutdown after continuity lock loss
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T06:09:39Z'
updated_date: '2027-01-01T06:19:09Z'
field_updated_at:
  content: '2027-01-01T06:19:09.274Z'
  status: '2027-01-01T06:19:09.274Z'
labels: []
dependencies: []
ordinal: 753000
workflow_history:
  - at: '2027-01-01T06:09:40Z'
    status: In Progress
  - at: '2027-01-01T06:19:09Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Diagnose Ubuntu job 164418991686 on 97bbbc7. Distinguish live descendants from pending OS cleanup in the DEV-40 execution and owner lock regressions. Preserve cancellation and recovery fencing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Explain the Linux failure with process evidence and reproduce the relevant boundary on Bun 1.5.0.
- [x] #2 Require shutdown on loss of either lock without weakening failure detection or overlapping recovery checks.
- [x] #3 Verify focused Linux and Windows behavior, quality gates and limitations.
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
Reproduce with the exact Bun version on Linux, inspect child PID and process group after lock loss, bound supervisor cleanup at the owning boundary and preserve recovery fencing. Verify both continuity paths, adjacent writer and timeout behavior, Windows path and compiled distribution.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Observed Ubuntu job 164418991686 at 97bbbc7 failing lines 456 and 907 of cli-continuity.test.ts after ECOMPROMISED. DEV-40 previously verified on Windows and closed. Linux group probe with the unchanged execute and a nested bun run build child on Ubuntu 24.04 with Bun 1.5.0 saw a surviving PID in 11/15 immediate checks (R or Z in proc, absent after 5 ms). Child exit only reaped the leader. Verify group disappearance without test sleeps or retrying failed checks.

Both — Ubuntu CI at 97bbbc7cfb1bbcf69b49650b651ae5677b7bbaa8 reported ECOMPROMISED before group members disappeared. SIGKILL delivery and closed streams did not establish descendant exit. POSIX supervision now probes the original group with signal zero until ESRCH within the existing one-second pipe cleanup budget. No test sleep, timeout increase, recovery change or Windows job change. Retain an init process that reaps orphans in containers. A group still present after the deadline fails cleanup and cannot produce passing evidence.

L3 local verification with Bun 1.5.0 and scoped edits on that base.
- Ubuntu 24.04 x64 isolated container. The ordinary init sometimes reaped before assertion. With a test parent reaping orphan exits every 80 ms the original code FAILED both unchanged lock cases at lines 456 and 907 and the new output overflow case. Same setup PASS 3/3 after correction. Nested child PID absent immediately in 15/15 direct probes. Separate injected signal-zero probes PASS for EPERM propagation, persistent group rejection after 1009 ms and normal leader success.
- PASS bun test cli-continuity and cli-quality with isolation, 10000 ms test timeout, two Linux workers, LCOV and JUnit from the source CLI. 66 passed, 2 Windows skips. Windows x64 JS bundle and serial platform arguments passed 67 with one POSIX skip. Kept compromised-lock, overlapping recovery, interrupted state and direct PID assertions. Local Linux dependencies initially lacked platform bindings. Restored Tailwind from the installed package and verified Linux Parcel and OpenTUI tarballs against bun.lock.
- PASS bun run check (1624 files, 230 informational diagnostics only), bun run check:types, Linux and Windows CLI bundles, Windows bun run build. PASS Linux bundled and Windows compiled quality types deadline probes with a real nested child, exit 1, unverified evidence and child gone. PASS independent read-only review and manual review of cleanup ordering and scoped diff. Updated Unreleased. No active checkpoint for DEV-51. NOT_RUN macOS, full repository and hosted CI reruns. No workflow or gate changes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed the race between leader exit and process group cleanup after continuity lock loss. POSIX supervision now checks for group disappearance within the existing drain deadline. Verified both original failures and a new case without inherited pipes.
<!-- SECTION:FINAL_SUMMARY:END -->
