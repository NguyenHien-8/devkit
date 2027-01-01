---
id: DEV-69
title: Resolve coverage sources and aggregate compatible units across passes
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T22:51:26Z'
updated_date: '2027-01-01T23:18:49Z'
field_updated_at:
  content: '2027-01-01T23:18:49.762Z'
  status: '2027-01-01T23:18:49.761Z'
labels: []
milestone: m-3
devkit_specification: .::spec-8#b77da8ba-62b0-4f0f-b25f-4e27c19649f7
dependencies: []
ordinal: 771000
workflow_history:
  - at: '2027-01-01T22:51:29Z'
    status: In Progress
  - at: '2027-01-01T22:59:35Z'
    checked: {ac: [1]}
  - at: '2027-01-01T23:16:35Z'
    checked: {ac: [2, 3], dod: [1]}
  - at: '2027-01-01T23:18:49Z'
    from: In Progress
    status: Done
    checked: {ac: [4], dod: [2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plan 3. Preserve native semantics and expose independent execution and inventory gaps across authorized scopes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Cancellation handles transient EPERM while persistent uncertainty fails closed.
- [x] #2 Verified paths, packages, generated mappings and repository partitions preserve ownership.
- [x] #3 Compatible measurements union once. Missing work, provenance, conflicts and native dimensions remain explicit.
- [x] #4 Compare equivalent fixtures and DevKit workloads, CI contracts, performance and independent review.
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
Isolate CI failure. Trace inventory and imports. Implement resolution, mapping and dimensional unions. Integrate CI and scopes, compare DEV-68, review and qualify.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DevKit Product and Development. CI 53202027924 job 164751149393 shows permission denial at kill(0) observation in waitForGroupExit. Isolated with injected group and descendant denial. Red before, green after bounded retry with original deadline. Persistent EPERM and unexpected errors fail closed. Native macOS NOT_RUN. DEV-68 replay baseline 16 positive, 0 zero, 1246 unmeasured, 115 unsupported, 2180 excluded, 645 of 1407 measured lines. Implemented first resolver, map, inventory, union and scope pass.

Windows x64 Bun 1.5.0 at bfcd30c3 plus DEV-69. L3 impacted platform selection with CI bundle and isolation: 130 passed, one OS skip. Initial direct invocation hit default timeout and exposed equal LCOV from distinct tests. Native JUnit binds actual executions. Existing platform settings unchanged. Independent cold review identified lost package prefixes, unverified generated coordinates, traversal before normalization, mixed denominators and premature publication. Fixed and verified, including 26 affected cases after review. Windows junction requires native permissions. Node V8 CI tooling 27 passed, five source records including scanner campaign receipt and missing, traversal and stale rejection. bun run check PASS, 1684 files no errors/warnings. quality run --quality-profile focused --allow-execution --json PASS, three executed including root, engine and scanner type checks. No portable reuse. Optional cccc and codehygiene unavailable, reviewed manually.

Equivalent DEV-68 replay from isolated source archive with same LCOV 32896f343650f6e80f1f0debe916f18fc4835a2946a05b6054d009e67765e8fb: both 628/1407, 16 positive, 0 zero-hit, 1246 unmeasured, 115 unsupported, 2180 excluded, no conflicts. Earlier 645 was a different capture, not used for comparison. 200 packages, 200k executable lines with 100k hits across five samples: median 147 to 73 ms and max RSS 121388 to 92412 KiB. Timings are local observations. Source digest and Git inventory held fixed. Updated Unreleased, map and guides.

PASS managed Windows x64 build 1.1.0 SHA256 cc61cbce78c14af12b66fbb86aa85050d404de41f865d470cc1e134c651b5186, smoke-compiled-build, source vs binary JSON equivalent across producer roots, 2/2 union, unmeasured gap and stale digest refusal. Initial supplementary fixture omitted schema v and was rejected as expected. Corrected via DEVKIT_DATA_VERSION. Build observed in this live session with unchanged installed dependencies, toolchain, sources and configuration. Only Task completion edits since build. Local evidence only. Manual diff, documentation, delivery and dogfooding review complete. No blocking findings. Native macOS ARM64 and Linux, full scanner and unrelated suites NOT_RUN. No verified coverage for noninstrumented children. Flat map projection limited to unambiguous line-only inputs.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Resolved bounded EPERM observation, canonical package paths, verified line mappings, authorized rollups and per-metric unions. Missing executions and unmeasured inventory remain distinct. Tightened CI receipts and profile publication. Verified Windows contracts and executable, offline producer fixtures and CI rejection paths.
<!-- SECTION:FINAL_SUMMARY:END -->
