---
id: DEV-39
title: Detect linked document changes with identical timestamps
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T16:25:35Z'
updated_date: '2026-12-31T16:40:19Z'
field_updated_at:
  content: '2026-12-31T16:40:19.657Z'
  status: '2026-12-31T16:40:19.657Z'
labels: []
dependencies: []
ordinal: 741000
workflow_history:
  - at: '2026-12-31T16:25:37Z'
    status: In Progress
  - at: '2026-12-31T16:29:24Z'
    checked: {ac: [1]}
  - at: '2026-12-31T16:40:19Z'
    from: In Progress
    status: Done
    checked: {ac: [2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Investigate the Windows linked-folder timeout observed during DEV-36 and DEV-38 and correct the watcher without increasing deadlines or weakening assertions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reproduce and explain the missed linked document with controlled filesystem observations.
- [x] #2 Detect initial membership and subsequent edits while preserving idle behavior, link safety and existing timeouts.
- [x] #3 Pass affected regression tests, checks, build and compiled smoke.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Trace the polling baseline, capture a failing case, correct the watcher and verify the original scenarios and controls.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
On Windows x64 at f569d66 the first document remained invisible in 1 of 40 live junctions. Exactly that directory retained both mtimeNs and ctimeNs. All 39 changed timestamps were detected. With native events suppressed the poller only rebuilt discovery on a timestamp change. A fixed-time integration regression failed before the fix at the existing 8000 ms Windows deadline. The name comparison passed in 2.09 seconds including same-count replacement. Next verify idle, nested and existing watcher behavior, the Windows profile and the executable.

Windows x64, Bun 1.5.0, f569d664b7e514bee4c8a9fcfae89318af058a29 plus scoped changes. PASS bun run check (189 informational diagnostics), bun run check:types, bun run build and devkit.exe 1.1.0. Browser smoke on loopback returned the new and edited document behind a junction with fixed directory mtime. Live ContentStore probes detected 40 of 40 normal writes and 40 of 40 forced collisions. PASS bun test --isolate for task-watcher, content-store, config-watcher and docs-recursive (113 passed, 4 skipped). PASS bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 --reporter=junit with current test bundle and private TEMP (42 files, 716 passed, 34 skipped, zero failures). Original empty folder case passed in 2.05 s with the same deadline. Manual scoped review of discovery, idle reads and epoch behavior. cccc and codehygiene unavailable. No changes to timers, storage writes, permissions, test skips or existing assertions. Updated Unreleased. NOT_RUN Linux, macOS and full profile.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Corrected discovery behind folder links by comparing visible entries when directory timestamps are unchanged. Added deterministic coverage for first arrival, same-count replacement and idle behavior. Existing document edits continue through the file metadata check.
<!-- SECTION:FINAL_SUMMARY:END -->
