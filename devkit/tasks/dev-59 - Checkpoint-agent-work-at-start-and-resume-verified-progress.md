---
id: DEV-59
title: Checkpoint agent work at start and resume verified progress
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T12:02:09Z'
updated_date: '2027-01-01T12:26:01Z'
field_updated_at:
  content: '2027-01-01T12:26:01.042Z'
  status: '2027-01-01T12:26:01.042Z'
labels: []
dependencies: []
ordinal: 761000
workflow_history:
  - at: '2027-01-01T12:02:11Z'
    status: In Progress
  - at: '2027-01-01T12:17:30Z'
    checked: {ac: [1]}
  - at: '2027-01-01T12:26:01Z'
    from: In Progress
    status: Done
    checked: {ac: [2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Avoid missing checkpoints and unnecessary repeat work after quota interruptions in an authorized workspace.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Start safely before edits and surface active tasks missing checkpoints without crossing scopes
- [x] #2 Resume the correct next step after managed checks across processes and reject uncertain evidence
- [x] #3 Verify CLI, interruption and isolation regressions and document the agent workflow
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
Trace discovery and evidence, implement guarded start and managed handoff, verify fresh sessions and compiled CLI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Both: DEV-54 and DEV-57 first persisted progress well after activation. No claim hook or discovery of missing checkpoints. Added guarded start and automatic checkpoint on opted-in claim. Red to green Windows regressions for discovery and new ignored output. Independent L3 review found first-output drift and sealed Task reopening. Fixed both and verified the failure paths including unrelated drift. Fresh process revalidation matched the exact portable selection, skipped replay, and rejected a changed plan. Windows platform profile running.

Windows x64, Bun 1.5.0, main at 3b67ed23 plus scoped diff. PASS bun run test:platform (772 pass, 35 skip, 0 fail, 42 files including all 49 Continuity cases). PASS test:focused five adjacent single and batch Task edits. Initial fixture hard-link EPERM in sandbox resolved in native Windows temp. Split two long new tests by behavior after a default test timeout, retaining assertions and project timeout. PASS bun run check (234 info), live continuity run types (check:types) and build with dist/devkit.exe artifact, v1.1.0. Fresh executable confirmed DEV-59 next action and SHA-256. Isolated compiled create, bootstrap, save, repeated start and stale write denial passed. PASS help, protected blocks and 77 local links. DEV-59 progress-only edits do not affect build inputs. Dependencies and scripts unchanged during live measurements. Nonportable types and builds remain session-local. Self-review and independent review complete. cccc and codehygiene unavailable, manual path and diff review. Updated Unreleased and agent guidance. NOT_RUN real account login, Linux, macOS and full unrelated suites.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Checkpoint at explicit Task claim, surface missing or reopened work safely and preserve next actions with verification. Support authorized profile rediscovery without test replay when evidence is reusable. Detect changed build artifacts and reject ambiguous or stale handoffs.
<!-- SECTION:FINAL_SUMMARY:END -->
