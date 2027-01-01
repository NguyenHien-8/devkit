---
id: DEV-55
title: Decouple DevKit and scanner builds from license files
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T07:48:41Z'
updated_date: '2027-01-01T08:36:54Z'
field_updated_at:
  content: '2027-01-01T08:36:54.070Z'
  status: '2027-01-01T08:36:54.069Z'
labels: []
dependencies:
  - DEV-54
ordinal: 757000
workflow_history:
  - at: '2027-01-01T07:48:43Z'
    status: In Progress
  - at: '2027-01-01T08:00:03Z'
    checked: {ac: [2, 3], dod: [2, 3, 4]}
  - at: '2027-01-01T08:36:54Z'
    from: In Progress
    status: Done
    checked: {ac: [1], dod: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Keep the third-party license archive in .github/license. Remove build-time notice collection, embedding and release validation. No build or publication requested.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local and distribution commands do not read or require license files
- [x] #2 Preserve notice sources, native scanner runtime assets and product license metadata
- [x] #3 Align checks, documentation and affected workflow paths without executing builds
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
- [x] #4 Assess dogfooding findings under docs/development/rules/verification.md#dogfooding-and-continuous-improvement
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
At 82012325 on main, removed explicit license file reads, staging and validation in Core, Engine, scanner builders, browser and map exports, npm files, Nix, Pages, CI and release commands. Retained AGPL identifiers and original vendor runtime assets. Moved the Elixir notice intact, preserved available dependency and scanner texts in the archive, including 183 Cargo.lock crate entries. Archive coverage depends on available sources and is not a certification of distribution compliance. Reviewed scoped diff, guides, links and Unreleased.

PASS bun run check (1625 files), bun run check:types (Core, Engine, plugins), build-inputs and scanner-qualification unit tests (6 total), node --test on ci-matrix, product-version and release-notes (10). Static review covered all 26 scanner entrypoints, 21 changed pinned adaptations and source credits with an isolated manifest and fonts. Independent read-only review found no blocking defects. DevKit Development finding: a path rule initially reported the AGPL repository URL as a file. Restricted it to local references. No previously compiled evidence reused.

L4 build, package installation, executable smoke and release qualification NOT_RUN per request. AC1 has source-level evidence only and awaits build verification. Local changes only. No commit, push or release.

Follow-up authorization supersedes the original local-only limitation. Build and verify before commit and push to main. Isolated Windows x64 fixture omitted 436 notice paths from the tree and installed dependencies. PASS bun run build, DevKit 1.1.0 compiled smoke including static export and packaged CLI registry install. 16 portable scanner packages built. The system Go 1.26.2 is too old for the worker, use cached Go 1.27.3.

PASS Windows x64 at 82012325 plus scoped changes. Built normal checkout dist/devkit.exe 1.1.0. In the isolated no-notice tree, 25 scanner packages built and passed scripts/architecture/qualify-scanners.ts --smoke via the compiled CLI. PASS scanner-fresh-checkout.test.ts for 24 applicable packages, 254 assertions (R covered by CLI, Swift pending). The separate DEVKIT_BUILD_OUTDIR bundle with 436 invalid notice placeholders returns 1.1.0 with no marker in output. Checked SHA-256 of 3456 checkout inputs against the initial build inventory, only this task changed. Temporary pinned SDKs for Go, .NET, Dart, JDK and Rust used without changing project versions. SwiftPM 6.4.1 started with private Windows runtime binding after missing compiler and side-by-side errors.

Final Windows x64 PASS. The verified Swift 6.4.1 SDK ran with app-local assembly resolution in TEMP. The production SwiftPM build used SwiftSyntax 050f1a346fbbac0ca2cfb15a95274f7bd1cf0ccf. Both the CLI scan and fresh-checkout test passed without that SDK on PATH. Total 26/26 packages built and scanned by the compiled executable without checkout or installed dependency notice files, 25/25 fresh-checkout examples passed with 264 assertions. Reused unchanged lint, types, regression and review evidence above. No source or test weakening for SDK problems. Other platforms, native Nix installation, release and remote CI NOT_RUN. Original vendor contents and manual redistribution obligations remain.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Decoupled compilation, scanner assembly, exports and distribution workflows from separate license files. Kept third-party texts in .github/license and preserved product SPDX metadata. Verified missing and invalid notice inputs on Windows x64 including all 26 scanner builds and compiled scans.
<!-- SECTION:FINAL_SUMMARY:END -->
