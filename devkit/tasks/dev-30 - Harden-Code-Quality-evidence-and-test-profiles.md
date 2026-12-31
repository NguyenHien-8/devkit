---
id: DEV-30
title: Harden Code Quality evidence and test profiles
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T09:45:46Z'
updated_date: '2026-12-31T10:18:57Z'
field_updated_at:
  content: '2026-12-31T10:18:57.346Z'
  status: '2026-12-31T10:18:57.345Z'
labels: []
dependencies: []
ordinal: 732000
workflow_history:
  - at: '2026-12-31T09:45:49Z'
    status: In Progress
  - at: '2026-12-31T10:18:57Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow up DEV-29 on revision provenance, process ownership and repository Bun test profiles. Correct scanner host fixtures.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Scanner upgrade and installation fixtures use scannerHost and enforce compatibility.
- [x] #2 Repository profiles preserve native CI discovery, isolation and separate coverage with validated identities.
- [x] #3 Cancellation and early process exit release streams and temporary resources.
- [x] #4 Reports preserve diagnostics and distinguish passing runs from verifiable evidence.
- [x] #5 Cross-platform contracts, native comparisons, checks, build and guidance verified.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce on baseline. Reuse the runner for profile planning. Harden capture and evidence, add regressions, compare native output and verify delivery.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows x64, Bun 1.5.0, baseline 72b933d. Before: scanner upgrade requested three releases instead of two, negative diagnostic lines passed and LCOV aliases counted twice. Replaced the product version and hardcoded compatible fixture with scannerHost. 14 source scanner cases passed. Focused regressions passed on Windows for retained writers, separate coverage and changed ignored config. Cold review identified ignored profile selections and diagnostic loss with invalid LCOV, now included in the follow-up cases.

Windows platform profile with coverage at baseline plus edits reported 668 pass, 34 skip and one timeout waiting for initial npm launcher watch output in 703 tests. Evidence correctly rejected, retained LCOV for 560 project sources. Native isolated launch with same bundle, workers, coverage and timeout passed in 2.5s. Compare the watch group with the same settings and repeat profile after hardening. Replayed stderr also exposed duplicate failure entries in Bun recap. Capped normalized findings by the native fail count and verified replay produced one. Added bounded pipe drain, abort cleanup, metadata checks and ignored profile input regression.

Verified 72b933d plus working fingerprint b787b2a9 on Windows x64 Bun 1.5.0. Watch and quality group 33 passed. Final quality test --profile platform --coverage --json matched native totals: 670 pass, 34 skip, 0 fail in 40 files, 2702 assertions. The initial launcher timeout did not recur (1936 ms), cause unconfirmed. Verified all 560 source line and hit totals against LCOV, dirty checkout correctly not reusable. On a clean three-pass Git fixture the source and compiled CLI matched native LCOV bytes per pass, merging one shared line once. Both profile plans matched CI runner discovery. Full Linux suite, macOS and POSIX process groups not run.

bun run check passed 696 files. Compiled Biome matched all 158 native infos and single-file tests matched 16 passes and LCOV. bun run check:types passed 8323 files plus Engine module checks, test:tooling 18/18. Windows build and compiled smoke including Architecture export and packaged scanner installation passed. Two independent reviews addressed and six links checked. Updated Unreleased.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bound local evidence to validated inputs and source revisions. Reused CI test discovery, isolated each report, prevented duplicate line counts and supervised child lifetimes. Corrected scanner fixtures without changing runtime gates. Use verified and reusable flags separately from execution status.
<!-- SECTION:FINAL_SUMMARY:END -->
