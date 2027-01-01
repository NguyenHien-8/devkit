---
id: DEV-70
title: Align TypeScript 7.1.2 and Node.js 26.15.1 LTS across DevKit and CI
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T23:27:36Z'
updated_date: '2027-01-01T23:48:58Z'
field_updated_at:
  status: '2027-01-01T23:48:58.881Z'
  assignee: '2027-01-01T23:27:48.297Z'
  content: '2027-01-01T23:48:58.881Z'
labels: []
dependencies: []
ordinal: 772000
workflow_history:
  - at: '2027-01-01T23:27:38Z'
    status: To Do
  - at: '2027-01-01T23:27:48Z'
    from: To Do
    status: In Progress
  - at: '2027-01-01T23:48:58Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Synchronize the supported development, CI, distribution and Nix toolchains. Preserve Bun 1.5.0, scanner behavior, tool APIs and existing gates.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 DevKit type checking uses TypeScript 7.1.2 with consistent lockfiles and verified scanner dependencies
- [x] #2 Node 26.15.1 LTS powers local verification, applicable workflow jobs and Nix tooling with Bun unchanged
- [x] #3 Affected checks, tooling regressions, build and executable smoke pass with evidence recorded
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
Trace compiler and runtime consumers, synchronize Node and TypeScript plus derived pins, verify clean installs, tooling and executable on Windows, review and deliver.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
352b08df, Windows x64. Resumed f9276b49 without drift or prior checks. Two new regressions failed before changes (no shared Node pin, Core 7.0.2 vs Engine 7.1.2). Node v26.15.1 Lithium archive SHA-256 checked. Bun 1.5.0 frozen isolated installs passed in both roots. All three installed tsc versions are 7.1.2. JS/Angular/React/Vue scanner runtimes require createSourceFile, absent from the 7.1.2 entry point and present in 6.0.3. Kept those runtime dependencies. CI lock generation passed with npm 12.2.3 and bun2nix 2.1.2. Reviewed notices and changed distribution inputs.

Windows x64 PASS with scoped Node 26.15.1, Bun 1.5.0 and TypeScript 7.1.2. Managed check:types, Biome, tests/unit/build-inputs.test.ts and build passed. Bun lint 766 files, actionlint 1.7.12, distribution 4/4, verify-runtime and compiled v1.1.0 smoke including Architecture export passed. Scanner tests for Angular, React, Vue, JS and TypeScript source usage passed 68 with 1 existing Windows skip. Independent review found no blockers. Updated Unreleased and verified the active 7.1.2 notices. Same-session evidence only, unchanged dependencies and source during verification, no portable claims.

DevKit Development finding. Local tooling-coverage initially passed 28 cases and failed native npm trust because npm root --global resolved outside the isolated prefix, selecting Node's bundled npm 11. Reproduced the CI prefix with NPM_CONFIG_PREFIX for npm 12.2.3. The single failed case passed all trusted and rejected chains. Keep that prefix when installing npm side by side. No duplicate suite or aggregate coverage claim. PASS Node archive SHA-256 and bin entries for Linux x64/arm64 and macOS arm64. Native Nix build BLOCKED on Windows without Nix. Other target builds, full application suite and hosted CI NOT_RUN. System-wide Node and Bun unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Synchronized type checking across all three workspaces and pinned Node.js 26.15.1 LTS for CI, release, Pages and Nix. Preserved the four scanner runtime APIs and protected the shared version file in distribution checks.
<!-- SECTION:FINAL_SUMMARY:END -->
