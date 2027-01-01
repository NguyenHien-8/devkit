---
id: DEV-50
title: Harden repository quality gates and revision-bound coverage
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T04:20:28Z'
updated_date: '2027-01-01T05:17:10Z'
field_updated_at:
  content: '2027-01-01T05:17:10.696Z'
  status: '2027-01-01T05:17:10.696Z'
labels: []
dependencies: []
type: enhancement
ordinal: 752000
workflow_history:
  - at: '2027-01-01T04:20:31Z'
    status: In Progress
  - at: '2027-01-01T05:17:10Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Audit effective authored source, test and LCOV coverage in Core, Architecture, scanner packages and tooling. Preserve native qualification, authorization, resource limits and independent gates.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Align Biome, staged checks and strict TypeScript projects across supported authored modules with explained exclusions.
- [x] #2 Reconcile Bun, scanner and Node test discovery and execution without duplicate suites, preserving isolation, DOM, platform and native contracts.
- [x] #3 Inventory eligible sources, verify report identity and totals, preserve diagnostics and emit deterministic revision-bound line artifacts without inventing measurements.
- [x] #4 Record module counts, regression and parity results, dogfooding, independent review and limitations. Align scripts, CI and docs without reducing release gates.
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
Compare tracked inventory with real tool selection, close independent gaps, share native validation and export across existing passes, then integrate and verify by impact.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
L3, baseline b55c46e on Windows x64. Both — repository discovery omitted 909 Biome engine files and 110 TypeScript test suites plus a helper. Package test and CI plans diverged. LCOV described loaded modules only. Compare effective selection with Git inventory, share execution plans, retain native outputs and label absent sources independently of hit counts. DevKit Development — sandbox denied junctions and hardlinks in cross-boundary integration tests. Confirmed all 9 cases and 59 assertions passed with authorized native filesystem access. Independent toolchain qualification remains required.

Verification on b55c46e plus the DEV-50 worktree, Windows x64, Bun 1.5.0 and Node 26.12.1. Local evidence only. The authorized CLI reported verified results for Biome, types and the focused coverage check. Dirty inputs, installed tools and ignored paths preclude portable reuse. No report was transferred to a new HEAD.

- PASS bun run check and quality biome. Verbose native selection matched Git for all 1,584 supported code files. Core 680, Architecture 570, plugins 306 and tooling 28. Native and CLI counted 1,622 files including JSON, zero errors, 2,545 warnings and 230 informational diagnostics. Staged fixture covered newly added files and retained invalid scanner inputs. No rule relaxation. Removed 689 provably redundant assertions after checking consuming projects. Remaining warnings are noNonNullAssertion (Architecture 1,318, plugins 1,227). Their removal was not proven safe under all consumers. Keep them visible and narrow per invariant when touching those sites. No fixture changes.
- PASS quality types running bun run check:types, including module checks and both tsc projects. Resolved direct roots by owner are 692 Core, 567 Architecture and 305 scanner TS files. Only 33 engine input fixture TS files excluded. The root Bun checker reads 1,126 files including transitive modules. PASS root checker after the final template string and test edits. The independent scanner action qualifies its own native host install.
- PASS bun run test:tooling (25 tests, 10 Node files), 3 scanner plan cases and 7 portable scanner cases. Discovery reconciles 345 files, with 248 full, 87 additional paired plugin suites and 10 Node. Standalone full scanner qualification includes 88. Platform plan parity covers 42 files.
- Initial bun run test --coverage-dir outside the checkout returned FAIL. Architecture 532 passed and 3 skipped across 109 files. Core 2,147 passed, 73 skipped and 2 failed across 120 files. Serial DOM 342 passed across 19 files. Both — CLI NO_COLOR and host TERM=dumb hid rows under TUI popups. Two color-dependent tests now isolate and restore their terminal environment. PASS both focused failures with 6 expectations in the same monochrome environment. Full run overlapped edits and correctly withheld aggregate. These are diagnostic observations, not a new green full run. Did not rerun successful suites on request.
- PASS bun run build for Windows x64 and compiled quality test on quality-reports with coverage, 11 passed, 318 of 322 observed production lines hit. 5 measured and 1,208 unmeasured. Eligible Bun inventory by module is Core 527, Architecture 457, scanners 212 and tooling 17. 106 native worker files and 9 scripts or completions unsupported. Native LCOV parity, failed output retention and profile aggregation passed. PASS new ignored scanner parent-config drift regression.
- Both — Bun included two external temporary modules and produced incompatible executable sets (86 and 85 lines) for architecture-markdown.ts. Preserve raw files, list exclusions, withhold certification and export only compatible project hits. PASS temporary Git full-profile simulation with Actions metadata and ignored transcript output, three distinct JUnit files, four passing tests, one measured source counted once and one unmeasured. Export fixtures also exercised failed and stale runs, missing sources and deleted files. Scanner artifacts remain raw, unverified and separate.
- PASS independent read-only review against b55c46e with sampled engine diff. Addressed root path alias rejection, ignored-path drift and shell inventory. Prepared ignored transcript directory and verified Git listing with a log. PASS documentation links and working diff whitespace. Updated Unreleased. No active continuity checkpoint. NOT_RUN hosted Linux Expect, macOS and other native hosts, full scanner builds, Nix and release verification. actionlint unavailable. CI and release gates retained.

PASS staged inspection and git diff --cached --check. 842 implementation and documentation paths including 814 engine paths. No fixture edits, rule suppressions, release workflow changes or unrelated working edits found.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified lint and strict project scope, reconciled Bun and scanner ownership, preserved host gates and added revision-bound coverage from existing passes. Native evidence is retained separately. Remaining lint warnings and local verification limits are in Notes.
<!-- SECTION:FINAL_SUMMARY:END -->
