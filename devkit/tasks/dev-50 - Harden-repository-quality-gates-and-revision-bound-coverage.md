---
id: DEV-50
title: Harden repository quality gates and revision-bound coverage
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T04:20:28Z'
updated_date: '2027-01-01T05:44:47Z'
field_updated_at:
  content: '2027-01-01T05:44:47.695Z'
  status: '2027-01-01T05:44:47.695Z'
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
  - at: '2027-01-01T05:22:32Z'
    from: Done
    status: In Progress
  - at: '2027-01-01T05:44:47Z'
    from: In Progress
    status: Done
    checked: {ac: [5]}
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
- [x] #5 Eliminate all 2,545 remaining noNonNullAssertion diagnostics without weakening rules, typing or existing behavior.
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

Classify by expression and type consumer, preserve observable absence and evaluation order, verify actual runtime paths, lint and strict projects and independently review.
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

Follow-up at a9d1e03. User requested removal of all 2,545 remaining non-null diagnostics with unchanged lint policy and runtime behavior.

DEV-50 follow-up verification on Windows x64, Bun 1.5.0, L3. Base a9d1e03b90b1b37f3aea4ae277cc2101d23c4a58 with the scoped edits in this session.
- Root cause — 2,545 TypeScript postfix assertions in 381 Groma files (1,357 in tests, 1,188 elsewhere). Calls accounted for 945, properties 624, indexed reads 562, parenthesized expressions 239 and identifiers 175. Removing syntax alone failed strict checks. Narrow optional values in context, keep nullable entries and require only guaranteed results or slots. Missing required values now fail at the lookup, so diagnostics for invalid internal states can differ. Preserved method receivers, falsy values and failure assertions.
- PASS bun run check and DevKit quality biome --allow-execution --json agree on 1,624 files, zero errors and warnings including noNonNullAssertion. Native reported 230 infos. CLI verified, non-reusable (dirty, installed dependencies and ignored paths). This is local evidence for those inputs only. PASS bun run check:types including engine module boundaries and scanner tsc. PASS Node test-profiles and type-coverage (5). No rule, type configuration, fixture, CI or release gate changes.
- PASS fresh CLI bundle with runTests from the full plan. Architecture 534 passed, 3 platform skips across 110 files. Selected Core server and scanner qualification 9 passed, serial DOM Architecture 14 passed. PASS Windows bun run build, --version and architecture view --plain. PASS compiled scanner and NASM 5, packaged Kotlin, Scala, COBOL, Dart, Elixir and Ruby selection 16, Java selection 4 and Java/Dart fresh checkout 2. Used cached native workers, rebuilt changed Java and Dart adapters in temporary packages. Two Java tests initially rejected the stale asset list. Verified unchanged native digests and regenerated bundle inventories via packageAssets before both passed.
- DevKit Development — initial 73-file scanner selection had 519 passes, 4 skips and 14 failures. All failures resolved. Go 1.26.2 from PATH was below the required version. Selecting the installed Go 1.27.3 passed all 13 Go cases plus Python, Go and Rust native execution checks. Kept optional Python ownership lookup negative cases intact. PASS focused Python and Ruby regressions. Both — independent read-only review found Ruby keyword shorthand must preserve an unresolved route and the shared helper must select all supported scanners. Both red cases passed after fixes. Reviewer confirmed no remaining sampled blockers. PASS final self-review and staged whitespace. Compared all 381 original paths plus helper and tests and scanner selection.
- NOT_RUN full cross-host qualification, full Core rerun and release matrix. No local full Swift or JDK toolchain build. Swift adapter bundled. BLOCKED optional packaged registry install smoke by automatic approval review over potential .npmrc credential access. Standalone local scanner and map passed separately. No additional changelog entry for this internal lint refactor, quality alignment already in Unreleased. No active continuity checkpoint.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified Biome and strict project scope, reconciled Bun and scanner discovery, preserved native qualification and added revision-bound coverage from existing passes. Removed all 2,545 remaining non-null assertion warnings without changing lint rules. Added regressions for nullable lookups, Ruby route uncertainty and shared scanner qualification. Verification scope and local limitations are in Notes.
<!-- SECTION:FINAL_SUMMARY:END -->
