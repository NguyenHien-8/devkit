---
id: DEV-29
title: Add project-scoped Code Quality checks and unify Biome
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T09:04:46Z'
updated_date: '2026-12-31T09:22:26Z'
field_updated_at:
  content: '2026-12-31T09:22:26.610Z'
  status: '2026-12-31T09:22:26.610Z'
labels: []
dependencies: []
ordinal: 731000
workflow_history:
  - at: '2026-12-31T09:04:50Z'
    status: In Progress
  - at: '2026-12-31T09:22:26Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Run authorized local checks with revision-scoped evidence. Use DevKit to verify the results against native tools without replacing independent CI gates.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One full Biome check includes TS and TSX with aligned staged and CI coverage.
- [x] #2 Headless checks enforce project identity, consent, cancellation and explicit failure or stale results.
- [x] #3 Biome, type checks, Bun tests and LCOV retain raw and structured evidence matching native tools.
- [x] #4 Focused tests, build, guidance and dogfooding demonstrate the contract.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Consolidate checks. Inspect source resolution and native output, implement the feature and CLI, compare direct and wrapped runs, review and verify.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
60f9bc7 Windows x64 Bun 1.5.0. Full Biome fixture passed. Shared scope exposed 4 formatting errors and import order. Normalized LF and import order. Fixed TS2339 by typing the subprocess environment, Core and Engine type checks passed. Sandbox denied junction and hard link creation. Outside it the grouped CLI test hit 10s under type-check load. Split independent cases without raising limits. Focused tests passed 10/10 including cancellation, stale dirty bytes, external sources and native LCOV equality.

Independent reviews reproduced false failure findings from test output, contradictory LCOV totals and missing index-only changes. Parse native stderr against failure totals, validate line records and Git index IDs, and reserve plain LCOV stdout for passing checks. cccc and codehygiene unavailable, used manual inspection. Added an Unreleased entry.

Windows x64 on 60f9bc7 plus working edits. Source CLI vs native tools at identical dirty fingerprint b0170705: Biome 2.6.11 diagnostics matched, Bun 1.5.0 counts and LCOV bytes matched for tests/unit/code-path.test.ts, check:types matched after removing elapsed time. Final dist/devkit.exe vs native fingerprint 5422defe: 692 files, 152 informational diagnostics, 16 passing tests and identical LCOV. bun run check and check:types passed (8319 files plus Engine). Targeted quality, completion and external-storage suites 36/36. Tooling 17/17. Build and smoke including Architecture export passed. Sandbox denied MSYS and hard links, reran affected fixtures outside it. Verified 12 guidance links and unchanged generated blocks. Other platforms and full application suites not run.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified staged and full Biome coverage. Added trusted per-project checks with revision-aware JSON, cancellation, raw diagnostics and isolated LCOV. Retained separate native CI gates and documented the execution boundary. Git evidence excludes ignored inputs. Non-Git results have no revision.
<!-- SECTION:FINAL_SUMMARY:END -->
