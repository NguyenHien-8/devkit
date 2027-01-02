---
id: DEV-72
title: Reconcile scanner comparison and TypeScript peer compatibility
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T00:46:59Z'
updated_date: '2027-01-02T01:04:43Z'
field_updated_at:
  content: '2027-01-02T01:04:43.455Z'
  status: '2027-01-02T01:04:43.455Z'
labels: []
dependencies: []
ordinal: 774000
workflow_history:
  - at: '2027-01-02T00:47:02Z'
    status: In Progress
  - at: '2027-01-02T01:04:43Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Resolve the remaining DEV-71 findings for the OpenTUI FFI peer and pinned Groma comparison without downgrades or weaker checks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Clean isolated installation and FFI usage verified on TypeScript 7.1.2
- [x] #2 Pinned comparison passes for Ada and all scanner files and rejects drift on either side
- [x] #3 Affected tests, checks, executable build and smoke pass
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
Reproduce install and comparison, trace dependencies and scanner diffs to their source, correct the contracts and verify both positive and negative cases.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DevKit Development on 0cb1de89, Windows x64. Reproduced the ^5 peer mismatch and Ada sync failure. Bun patch widens only the installed peer to the verified 7.1.2. Frozen isolated install PASS (304 packages), strict type consumer and FFI round trip PASS with unchanged dist files. Traced 129 TS files, 2 grammars and 5 suite changes to DEV-50 against 5736f3d1. Kept scanner implementations unchanged. Independent review caught a sixth suite without dual protection. Pinned all six. sync-architecture PASS (26 scanners, 1665 reference files, 187 mapped suites). Isolated --write rejected drift on both sides for Ada, web-task-camera and web-camera-motion and rejected a removed suite. Update paired digests after reviewing formatted changes. Scanner tests 114/114, engine including TUI 21/21, build inputs and qualification 8/8, Node type coverage and distribution 6/6 PASS.

Maintainer requested single-version support. Superseded the broadened peer with exact 7.1.2 and an equality regression (FAIL on dual range, PASS after patch). Fresh isolated frozen install of 304 packages, strict FFI type consumer with skipLibCheck false, unchanged runtime bytes and struct round trip PASS. Root, Engine, scanner workspaces, WASM and direct scanner consumers match 7.1.2. Rechecked affected distribution checksums and Bun lint (766 files) PASS. Registry peer metadata in the lockfile is not an installed compiler.

Final local PASS on Windows x64, Bun 1.5.0 and Node 26.15.1. Managed types (Core, Engine and plugins), Biome, build, compiled 1.1.0 smoke and packaged Ada initial scan and rescan (2 created then 2 refreshed). Verified same-session inputs and artifact, no portable evidence claim. Exact peer patch changes metadata only. Retained passing scanner and Engine results on identical source and runtime bytes. Manual diff review (codehygiene unavailable), documentation, checksums and changelog reviewed. No blocking findings. Other platforms, Nix and hosted CI NOT_RUN.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Pinned the OpenTUI FFI peer to the single TypeScript 7.1.2 compiler. Reconciled reviewed DEV-50 scanner changes and protected all six content-checked suites with reference and local fingerprints. Preserved scanner behavior and the upstream revision.
<!-- SECTION:FINAL_SUMMARY:END -->
