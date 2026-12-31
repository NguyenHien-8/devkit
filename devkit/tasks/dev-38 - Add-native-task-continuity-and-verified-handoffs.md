---
id: DEV-38
title: Add native task continuity and verified handoffs
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T15:24:51Z'
updated_date: '2026-12-31T15:54:28Z'
field_updated_at:
  content: '2026-12-31T15:54:28.331Z'
  status: '2026-12-31T15:54:28.331Z'
labels: []
dependencies: []
ordinal: 740000
workflow_history:
  - at: '2026-12-31T15:24:54Z'
    status: In Progress
  - at: '2026-12-31T15:42:00Z'
    checked: {ac: [1, 2]}
  - at: '2026-12-31T15:54:28Z'
    from: In Progress
    status: Done
    checked: {ac: [3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Keep DevKit Tasks authoritative. Add project-local continuity through Core and CLI with external immutable checkpoints and scoped recovery. Reimplement observable CIRNET behavior without proprietary sources or runtime dependencies.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Save, inspect, discover, bind and resume exact owner-qualified task context with drift and corruption detection.
- [x] #2 Serialize checkpoint changes, recover previous valid state and reject invalid paths, leaks and cross-scope reuse.
- [x] #3 Bracket authorized checks, detect interruptions, reconcile evidence, review and close against the live Task, and export a safe handoff.
- [x] #4 Dogfood in DevKit, verify fresh-context recovery, document workflow and pass affected L3 and compiled checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inspect reference contracts, implement storage and recovery first, save this Task, integrate existing quality execution, test failures and isolated resume, review and deliver.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Inspected cirnetlab/cirnet-devkit 9e061e6 read-only. Reimplemented behavior independently for licensing. Added private owner and agent scoped snapshots, drift inspection and controlled Code Quality checkpoints. Next verify crash recovery, permissions and the native CLI.

A fresh agent with no chat history used bootstrap to recover DEV-38, the exact next check, missing Biome evidence and all pending criteria. Independent review found empty evidence, reserved check names, stale binding, credential-like labels, alias conflicts and active recovery cases. Addressed these in validation, locking and tests. The first related-owner test exposed an undefined authorization list. Fixed and verified omission, explicit access and repository drift. The checkout changed during development as expected. No reference materials copied.

L3, Windows x64, Bun 1.5.0, main bf8b08561d341d183557f5762abf1ec74d10eed8 plus scoped changes. PASS bun run check, bun run check:types (Core, Engine, boundaries), bun run build and devkit.exe 1.1.0 smoke. A clean temporary repo verified bootstrap, binding, managed unit test, reusable handoff, unchanged Git status and stale evidence on input change. DEV-38 continuity run --check biome passed verified with Biome 2.6.11. The dirty checkout correctly prevented portable reuse. Manual review covered scope, recovery and locking. cccc and codehygiene unavailable. Checked links, generated guidance, new Task defaults, discovery in full and platform, scoped diff and Unreleased entry.

Windows bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 --reporter=junit with compiled test bundle. First run FAIL 713 passed, 34 skipped and one linked-folder watcher timeout also seen on DEV-36. Watcher file alone PASS 16 with 1 skipped. Same 42-file profile without concurrent build or tests PASS 714, 34 skipped, zero failures including all 12 continuity cases. No timeout or assertion changes. Watcher timing cause not proven. NOT_RUN Linux, macOS, full profile execution and live account transfer. Fresh-context recovery used the same authorized workspace and local store. Protect the unencrypted store with OS permissions.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added native scoped Task checkpoints, read-only resume and handoff, controlled checks with evidence validation, interrupted-operation recovery and explicit review and closure. Updated CLI guidance, rules, skills, project defaults and regression discovery. Verified a fresh agent could continue at the pending action without running a command from the checkpoint.
<!-- SECTION:FINAL_SUMMARY:END -->
