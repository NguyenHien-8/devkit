---
id: DEV-78
title: Orchestrate native multi-language coverage providers
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T05:14:09Z'
updated_date: '2027-01-02T05:48:36Z'
field_updated_at:
  content: '2027-01-02T05:48:36.639Z'
  status: '2027-01-02T05:48:36.638Z'
labels: []
milestone: m-3
devkit_specification: .::spec-12#e551d7e9-6774-46aa-aa7d-f626c5e4fd08
dependencies: []
ordinal: 780000
workflow_history:
  - at: '2027-01-02T05:14:11Z'
    status: In Progress
  - at: '2027-01-02T05:48:36Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement Plan 7 with existing Code Quality and Coverage Core.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Plan and execute JavaScript toolchains through a bounded native contract.
- [x] #2 Integrate systems and Python toolchains.
- [x] #3 Integrate Go, JVM and .NET toolchains.
- [x] #4 Integrate Swift, Dart, Flutter, PHP and Ruby.
- [x] #5 Verify profile safety, evidence, reports, CI, native performance and publish a compatibility matrix.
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
Extend provider execution and collection, then verify each language wave with isolated tools and offline contract fixtures. Check mixed profiles and compiled behavior, review and document limits.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Bun 1.5 actual 11 passing tests and 711/1486 lines. Node 26.15.1 measured a DevKit reports.ts copy in isolation with native DA count agreement, wrong pin and failing suite rejected. Empty TN-only Node report on a subprocess-only tooling suite was correctly invalid. Both Vitest engines contract tested only, local packages unavailable. HEAD CI and Architecture passed.

Python unittest and pytest-cov, Cargo, Clang and GCC plans integrated with supervised build, test and export stages. Type checks and 30 offline assertions passed including parser versions and empty-test rejection. No cargo-llvm-cov, compiler exporters or Python coverage installation available. Native qualification remains NOT_RUN.

Go 1.26.2 on Windows verified exact 2/3 statements, matching blocks and source. Complete evidence accepted only with receipt, line gate and failing tests rejected. Warm 47.7 ms planning, 4432 ms total, 3394 ms test. 46 offline assertions passed. No local Maven, Gradle or .NET SDK. JVM and Coverlet results remain contract only.

Added SwiftPM, cached Dart and Flutter tools, PHPUnit and SimpleCov contract paths. All four offline parser groups passed with 66 assertions. No installed runtimes for these five. Probe and real report support are not certified outside observed versions.

Windows x64 Bun 1.5.0 focused tests over 7 files passed 107, one POSIX skip, 797 assertions. Added inert plan matrix reproduced rejected compound Coverlet filename, corrected validation and reran native contracts 13/13 (158 assertions). CI tooling via Node --test coverage, ci-matrix, ci-trust, type-coverage, test-profiles passed 21/21. Bun lint 790 files clean. Independent review led to canonical Dart and Flutter paths, export failure diagnostics, nonportable evidence and Swift summary safeguards. Go qualification 2/3 statements and blocks, failed test rejected. Observed plan / collection / total ms: Go 43/25/4915, Node 47/16/1609, Bun 47/91/4136 (11 tests, 715/1490 lines after extraction). Native tools outside these three and non-Windows runs NOT_RUN. No remote qualification claimed.

At 13ff3b60 plus scoped changes on Windows x64, Continuity types (root, engine, plugins), Biome 2.6.11 and build passed. Verified build SHA256 a3a9edebe8dc7ae12909ec854788e7ecfa39c0af670984efc4ee10b8be0b92af and smoke-compiled-build.ts with 1.1.0. Compiled quality inspect, plan and authorized Node run verified 1/1 line, 1/1 function and 2/2 branches. Same live session and dependencies only. Reviewed scoped diff, architecture map, CLI and matrix, updated Unreleased. Optional codehygiene and cccc unavailable. Product finding: a compound file extension blocked Coverlet during discovery. The offline plan matrix reproduced this and now covers all new recipes. No further blocking local findings. Full native qualification for 14 providers remains NOT_RUN as documented.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Integrated four waves of native coverage recipes into Code Quality, isolated supervised output and retained independent evidence. Documented qualified Windows Bun, Node and Go examples separately from unqualified toolchains. No changes to publication authority.
<!-- SECTION:FINAL_SUMMARY:END -->
