---
id: DEV-65
title: Coordinate quality profiles, gates and reusable task evidence
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T16:48:55Z'
updated_date: '2027-01-01T17:38:13Z'
field_updated_at:
  content: '2027-01-01T17:38:13.025Z'
  status: '2027-01-01T17:38:13.025Z'
labels: []
milestone: m-2
devkit_specification: .::spec-4#2fa616c0-ad98-43c3-aa03-5a7546de6ea3
dependencies: []
ordinal: 767000
workflow_history:
  - at: '2027-01-01T16:48:57Z'
    status: In Progress
  - at: '2027-01-01T17:11:29Z'
    checked: {ac: [1]}
  - at: '2027-01-01T17:28:55Z'
    checked: {ac: [2, 3, 4]}
  - at: '2027-01-01T17:38:13Z'
    from: In Progress
    status: Done
    checked: {ac: [5], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Extend DEV-64 using shared providers, durable private evidence, declarative policy and task-level gates. Investigate the macOS owner-lock failure.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Diagnose cancellation and verify cleanup on available platforms without weakening the PID assertion.
- [x] #2 Plan and run safe profiles deterministically with deduplication and bounded resources.
- [x] #3 Evaluate policy independently of evidence and detect stale, missing or corrupt inputs.
- [x] #4 Tasks, Specifications and Continuity share scoped evidence without automatic acceptance.
- [x] #5 Dogfood native profiles, review independently, run L3 checks and compiled smoke.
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
Trace cancellation and fix fencing. Implement profile selection and policy contracts. Persist and revalidate owner evidence. Link to planning and recovery, measure native parity and verify delivery.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DevKit Product: macOS job 164640048219 observed a surviving PID after ECOMPROMISED. The group-only probe cannot prove individual PID reclamation. Track Darwin members through bounded cleanup. Windows focused cancellation/owner loss/inherited writers/job tests PASS 5 including simulated group disappearance. Darwin NOT_RUN here. The log cannot separate delayed reclamation from a live process or PID race.

DEV-65 implemented owner-scoped plans, gates, profile receipts and managed quality execution. Windows focused tests passed for single-pass LCOV and policy reevaluation, mixed roots, evidence damage/concurrency, profile admission, handoff, reviewed external and local claims. Discovered threshold/optional coalescing risk and receipt repair issues in independent review. Corrected applicability, invalid records, pins and claim-only assessments. An initial fresh process test exceeded 10s: removed unused Git snapshots for missing evidence and duplicate post-run observations. No increased timeouts.

Windows x64, Bun 1.5.0, main 89af2df9815cf4b8bcf59e4ec15bebcca5ccca82 with scoped DEV-65 working changes. PASS bun run test:platform with isolated CI bundle: 812 pass, 35 platform skips, 0 fail across 44 files. PASS targeted refresh of six quality and Continuity cases on final CLI after preserving legacy input fingerprints and tracking policy consumers. PASS bun run test:tooling 26/26, bun run check 1660 files 0 errors and warnings, incremental types. PASS quality run --quality-profile focused --allow-execution --json: one Biome pass (1660 files), project check:types including engine and scanner checks, one Bun test pass and JUnit/LCOV (11 pass matching platform, 359 of 365 measured lines). Owner evidence is nonportable due to installed dependencies, ignored paths and scripts. No cross-session claim. PASS managed build 5381 ms, verified local artifact SHA256 ed247172126d8b67c5f58958a3a9026c46de970a3b001f1c966cb92bd707437c, smoke-compiled-build.ts dist/devkit.exe 1.1.0 including Architecture export, compiled help and four plans. Corrected temporary harness to use DEVKIT_DATA_VERSION after an invalid schema rejection. Measured isolated native test plus coverage separately 2 runs 55 ms, compiled profile 1 run 1102 ms, second process 0 executions 478 ms. Equal one passing result and one covered line, no general speedup claim. Independent L3 review and follow-up PASS after addressing coverage applicability, damaged receipts, session and claim drift, pins and config inputs. Local explicit review regression initially reproduced stale claims due to YAML placement. Normalizing only claim position preserves historical assessment without allowing execution reuse. PASS 12 changed local links, diff review, changelog and map updated. Manual branch and diff review, cccc and codehygiene unavailable. NOT_RUN macOS ARM64 and other POSIX hosts, full Linux and release checks. Windows cannot establish the historical PID state. Affected selection conservatively uses full until dependency coverage is reliable.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Named profiles now coordinate trusted native checks and evaluate gates against private owner-bound observations. Tasks, reviewed Specifications and Continuity share validated evidence without automatic acceptance. Added bounded Darwin cancellation checks. Verified locally on Windows with no remote CI claim.
<!-- SECTION:FINAL_SUMMARY:END -->
