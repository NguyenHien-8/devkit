---
id: DEV-56
title: Remove executable license handling while preserving DevKit metadata
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T08:45:17Z'
updated_date: '2027-01-01T08:55:03Z'
field_updated_at:
  status: '2027-01-01T08:55:03.696Z'
  content: '2027-01-01T08:55:03.697Z'
labels: []
dependencies: []
ordinal: 758000
workflow_history:
  - at: '2027-01-01T08:45:20Z'
    status: In Progress
  - at: '2027-01-01T08:55:03Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow DEV-55. Remove license-specific logic from Architecture credits, README boards, scanner tooling and sync. Retain original notices in .github/license and existing DevKit AGPL metadata. Target affected tests and compiled output only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 No executable license-specific branches, notice reads, identifiers or display in the affected paths
- [x] #2 Preserve scanner package metadata, dependency links, board updates and sync safeguards
- [x] #3 Verify focused regressions, check types and lint, build and exercise the compiled executable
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
Reviewed f1e01187 on main. Removed executable license fields, rendering and conversions. Scanner packages inherit metadata with build-only fields excluded. Maintainer sync uses 16 review-only reference Git IDs and 36 verified local adaptation updates for package manifests, generators and builders. Preserved .github/license, product notices, AGPL metadata and ownership. Reviewed Unreleased and actual diff. codehygiene unavailable, manual review of affected branches and package outputs.

Windows x64, Bun 1.5.0. Before implementation two new build-input checks failed as expected. PASS bun run check after correcting Biome import order and formatting, bun run check:types, bun run build, compiled 1.1.0 smoke with Architecture and Browser exports. PASS 25 targeted tests (7 build and scanner contracts including all 26 manifests, 2 board exports, 11 OKF index tests, 5 isolated package scans covering Go, React, TypeScript, C and C++). Full regression and other targets NOT_RUN per scope. C/C++ used the pinned WASM, regeneration NOT_RUN without Tree-sitter CLI and Emscripten.

DevKit Development finding. PASS isolated sync including --write, no archive creation, 26 manifest checks and rejection of changed and deleted excluded inputs. Optional full comparison against 5736f3d1 FAIL on pre-existing Ada syntax.ts adaptation. Original pin ef3a500b differs from HEAD digest 6e309a89 independently of this task. Forty unrelated adaptation digests already diverge. Review those source changes separately before renewing pins. No unrelated pins or reference checkout changed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Remove executable handling of license files and labels from DevKit, scanner tooling and optional sync. Preserve AGPL product metadata and third-party documentation. README board placement now uses markers or appends, and Architecture Info retains names, versions and links.
<!-- SECTION:FINAL_SUMMARY:END -->
