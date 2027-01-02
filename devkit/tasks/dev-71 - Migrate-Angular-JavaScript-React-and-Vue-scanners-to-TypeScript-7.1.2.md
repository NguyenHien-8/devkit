---
id: DEV-71
title: Migrate Angular, JavaScript, React and Vue scanners to TypeScript 7.1.2
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T23:53:35Z'
updated_date: '2027-01-02T00:42:04Z'
field_updated_at:
  status: '2027-01-02T00:42:04.776Z'
  assignee: '2027-01-01T23:53:54.961Z'
  content: '2027-01-02T00:42:04.776Z'
labels: []
dependencies: []
ordinal: 773000
workflow_history:
  - at: '2027-01-01T23:53:38Z'
    status: To Do
  - at: '2027-01-01T23:53:54Z'
    from: To Do
    status: In Progress
  - at: '2027-01-02T00:42:04Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace TypeScript 6.0.3 across the four scanners without losing source analysis, semantic evidence, scope or independent packaging. Preserve Bun and SDK contracts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Four scanners run on TypeScript 7.1.2 without TypeScript 6
- [x] #2 Source and packaged scanner fixtures preserve operations, bindings, references, routes, diagnostic and isolation behavior
- [x] #3 Affected tooling, type checks, scanner builds, DevKit build and executable smoke verified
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
Inspect TypeScript 7 AST and checker, test transport on Bun and Vue integration, preserve representative fixtures, migrate shared APIs and packaging, qualify source and installed scanners, then validate host and deliver.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TypeScript 7.1.2 sync API with isolated first-party WASM runs on Bun. Eight before/after fixtures match after routing ordinary Vue imports to the native resolver (only TS version normalized). Initial regressions exposed a poisoned JS reactor after stack exhaustion, synthetic JSDoc visibility, an Angular option now recognized by TS7 and a Nuxt versionless stub. Preserve assertions and correct each cause.

Regression and independent review: fixed JS stack trap recovery and JSDoc visibility, replaced the obsolete Angular unknown-option input, handled versionless Vue stubs and per-package compiler lifetime. Red to green packaged Vue cases cover path aliases, TSX parsing and ordered macro inheritance. The final eight source observations still match 6.0.3 after version normalization. Distribution contract tests 4/4 passed. The optional reference check stops at pre-existing Ada drift outside scope.

Expanded per maintainer to all TypeScript consumers. npm latest is 7.1.2. Removed @volar/typescript (<7 peer) and seven unused direct/transitive packages in total, using Vue language-core scripts directly. Both lockfiles resolve only 7.1.2 including platform compilers. The latest bun-ffi-structs 0.3.1 declares a ^5 peer but loads no TS runtime and resolves 7.1.2 via OpenTUI. Preserve third-party metadata. Initial Windows qualification passed 97 and 4 checkout cases with 1 POSIX skip, but a caught template-only unnamed source error in output required correction. Requalify changed bundles. First Biome run identified import sorting and formatting fixed before final checks.

Final Windows x64 PASS with Bun 1.5.0 and Node 26.15.1: frozen scanner install, managed types, Bun lint, Biome, executable build and compiled smoke. Verified final managed checks in the same live session on unchanged code, tools, lockfiles and configuration. Only Task completion metadata follows. No portability claim. Native qualification for Angular, JavaScript, React and Vue: 97 pass, one POSIX-only skip, zero failures, four fresh checkout tests pass. All four install, scan and rescan with devkit.exe. All four package WASM assets match the SDK digest. Eight isolated packaged observations match the pre-upgrade fixture results except compiler version. Six distribution and type ownership tests passed. Independent review addressed script dialects, inherited options and compiler lifetimes. Manual branch and diff review used because cccc and codehygiene are unavailable.

All 43 touched scanner adaptations match their reference blob plus reviewed local digest. Optional repository-wide comparison FAIL at pre-existing Ada syntax drift confirmed on HEAD, outside this Task. Linux and macOS NOT_RUN. Development finding: a template-only SFC logged an internal compiler error despite a successful scan. Providing a syntax-only filename and reviewing stderr fixed it. CI now checks scanner and WASM compiler resolution alongside workspace pins.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All four scanners use the TypeScript 7.1.2 SDK and self-contained compiler. Vue no longer depends on a TypeScript <7 adapter. Preserved scanner ownership, operations, callbacks, source coordinates, language-specific diagnostics and the existing Bun toolchain. Updated documentation, changelog, distribution inventory and scoped maintenance digests.
<!-- SECTION:FINAL_SUMMARY:END -->
