---
id: DEV-40
title: Harden continuity recovery and verification evidence
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T23:12:46Z'
updated_date: '2026-12-31T23:34:22Z'
field_updated_at:
  content: '2026-12-31T23:34:22.367Z'
  status: '2026-12-31T23:34:22.367Z'
labels: []
dependencies: []
ordinal: 742000
workflow_history:
  - at: '2026-12-31T23:12:49Z'
    status: In Progress
  - at: '2026-12-31T23:27:31Z'
    checked: {ac: [1, 2, 3]}
  - at: '2026-12-31T23:34:22Z'
    from: In Progress
    status: Done
    checked: {ac: [4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Harden DEV-38 recovery, execution ownership, explicit scope reconciliation and evidence reuse within the native continuity CLI and Code Quality contracts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Recover a prior running snapshot only after stop confirmation. Cancel, drain and fence compromised execution.
- [x] #2 Explicitly retire obsolete inputs and optional checks, or replace selections with history and mandatory gates intact.
- [x] #3 Retain measured scope and limitations safely. Detect changed selected inputs and distinguish Task-only drift without promoting evidence.
- [x] #4 Reproduce failures, dogfood recovery, document contracts and verify affected L3 profile and executable.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce each defect, harden lock lifecycle, add validated reconciliation, retain quality provenance, prove drift decisions and verify the CLI.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Baseline e8a9dd1 Windows x64 Bun 1.5.0. Five new isolated regression cases failed before correction. Confirmed recovery mistook its own lock for a live operation, a managed child survived lock loss, obsolete pins and selections blocked reconciliation, changed ignored profile files escaped detection, and Task notes invalidated focused evidence.

Implemented guarded cancellation and settlement, explicit scope reconciliation, measured selection provenance and Task-only drift review. Independent L3 review identified profile executables, freeform Markdown scope and cancellation of Git probes. Reproduced both scope gaps in failing tests. Resolved with in-project executable fingerprints, Markdown comparison via native section helpers, and lock-loss signals through Git probes. The initial Task-only probe also exposed a missing path separator import, fixed and confirmed. All 18 continuity cases passed in the current Windows profile run. Remaining work is final qualification and delivery.

Windows x64, Bun 1.5.0, main e8a9dd116ae2b7507b05d9ee7c5699cdd2a295f1 plus scoped diff. PASS bun run check (705 files, informational diagnostics only), bun run check:types (Core, Engine, module boundaries), bun run build, bun test tests/integration/file-lock.test.ts --isolate --timeout=10000 (9 passed), bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 --reporter=junit (42 files, 722 passed, 34 skipped, zero failures, including 18 continuity tests). PASS compiled devkit.exe 1.1.0 smoke for explicit selection replacement, same-session review, redaction, ignored input drift and no discovery on resume. Actual direct quality and continuity profile fingerprints and limitations matched. Updated Unreleased and the continuity guide. Checked four changed links, protected block and scoped diff. Manual branch and error review used because cccc and codehygiene were unavailable. Independent review findings resolved.

Same-session basis for managed Biome 2.6.11 on DEV-40 before completion was verified and nonportable due to local changes, installed dependencies and ignored paths. Only this Task Markdown changed after that check. It is outside the Biome includes. Compare the CLI shim, installed binary, configuration, manifest, lockfile and measured inputs before closing. No handoff reuse. NOT_RUN Linux, macOS and full profile. Same-session confirmation is an operator attestation. All ambiguous or incomplete evidence needs a new run.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Hardened execution ownership, previous-snapshot recovery, authorized input and check changes, and scope-specific evidence validation. Retained actual selected files and safe executable references without persisting test environment values or raw reports. Progress-only changes can be reviewed in the current session. Required verification and Task checklists remain enforced.
<!-- SECTION:FINAL_SUMMARY:END -->
