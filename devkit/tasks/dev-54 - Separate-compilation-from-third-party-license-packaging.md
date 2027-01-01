---
id: DEV-54
title: Separate compilation from third-party license packaging
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T07:22:54Z'
updated_date: '2027-01-01T07:42:53Z'
field_updated_at:
  status: '2027-01-01T07:42:53.019Z'
  content: '2027-01-01T07:42:53.019Z'
labels: []
dependencies: []
ordinal: 756000
workflow_history:
  - at: '2027-01-01T07:22:57Z'
    status: In Progress
  - at: '2027-01-01T07:42:53Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Centralize tracked notices and preserve standalone distribution, static exports and scanner packaging.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Build without repository notice files
- [x] #2 Keep distribution notices and reject incomplete release inputs
- [x] #3 Verify affected packaging, tests, docs and compiled executable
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
Windows x64 Bun 1.5.0 on a2d29429. Independent review caught a stale MQL5 grammar path and blank scanner notice handling. Fixed both and added regression coverage. The first isolated fixture omitted unrelated SVG logos. Restored only assets and confirmed bun run build plus --version 1.1.0 without .github/license or root and Engine LICENSE files. The same fixture rejected --distribution as required. Verified 16 unchanged Git blobs and 12 scanner adaptation hashes against 5736f3d. Optional full architecture sync FAIL due to existing Ada syntax digest mismatch reproduced from HEAD, untouched here.

PASS bun run check, Core, Engine and scanner type checks (fixed TS2339 in Rust notice lookup and reran plugin tsc), 26 tooling tests, 4 notice and 3 scanner selection tests. PASS Windows --distribution build, compiled smoke including Browser and Architecture static notice texts, registry install, JS distribution bundle, npm pack dry run. Five real packages passed fresh checkout scans (Ada, Blood, MQL5, Mojo, Python). Rust generated notices offline. Other scanner builds, Nix and other OS NOT_RUN. CLI export link test timed out at 10 s during concurrent Cargo work, passed alone at 9.76 s with unchanged limit. Remaining 3 selected exports and 4 bundle publication tests passed. No timeout or CI gate changes. Dogfooding finding for development: keep native metadata generation separate from cold source CLI timing tests. Reviewed scope, guides and Unreleased.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Centralize tracked third-party notices while preserving DevKit and Engine AGPL licenses. Allow local builds without the notice tree, require notices during distribution, embed them in both static exports and keep scanner packages self-contained.
<!-- SECTION:FINAL_SUMMARY:END -->
