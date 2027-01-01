---
id: DEV-67
title: Harden native coverage artifacts and remove hosted publishing
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T19:42:42Z'
updated_date: '2027-01-01T19:58:23Z'
field_updated_at:
  content: '2027-01-01T19:58:23.792Z'
  status: '2027-01-01T19:58:23.792Z'
labels: []
milestone: m-3
devkit_specification: .::spec-6#93fb1497-1e7d-4707-80cb-867ccabe0565
dependencies: []
ordinal: 769000
workflow_history:
  - at: '2027-01-01T19:42:44Z'
    status: In Progress
  - at: '2027-01-01T19:56:49Z'
    checked: {ac: [1, 2]}
  - at: '2027-01-01T19:58:23Z'
    from: In Progress
    status: Done
    checked: {ac: [3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Windows job 164692994398 failed across Quality and Continuity. Preserve local measurement and remove external reporting.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Windows temporary aliases work and unsafe artifacts are refused with precise diagnostics.
- [x] #2 Coverage remains independent with validated CI artifacts and summary.
- [x] #3 Verify affected quality, evidence and Continuity regressions, review and compiled CLI.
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
Reproduce alias failure, harden report reads, retain native CI summary and artifacts, review and verify affected paths.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reproduced CI's two false UTF-8 failures with an 8.3 temporary base using Bun 1.5.0 on Windows. The long path worked. Canonicalizing only the trusted base restored the same CLI fixture. The remote runner did not print TEMP. Independent review identified deadline, combined limit, source diagnostics, cleanup and privacy issues, corrected in the shared readers and runner. The in-flight platform process had loaded the pre-BOM reader, so verify the changed suites in a fresh process.

Windows x64 at 304f05ac plus DEV-67 edits. Platform first pass 820 passed, 35 skipped, 1 new BOM diagnostic failure with the earlier reader cached. Fresh bundle reran all four affected suites with CI flags, 105 passed and 1 skipped, including all 20 original failures. Native Node/V8 tooling 27 passed, final workflow and campaign assertions 8 passed. JavaScript scanner 11 passed, 1 skipped, JUnit reconciled and 163 LCOV records streamed. PASS bun run check and Quality focused 3 executed, 0 reused, including full check:types and 11 report tests with 483 of 597 measured lines. Local evidence only due to installed dependencies, scripts and ignored inputs.

PASS managed Windows build and smoke-compiled-build for 1.1.0. Executable verified one real test and LCOV with an 8.3 temp alias, imported and exported coverage, refused a changed digest with no export. SHA-256 a729cacb24e0c26a94fd26deb5ecb305161c241f43b8ffbc4c4bb15a188925e4. Independent L3 review completed. Removed remaining untrusted source names and excluded paths from error output. Reviewed source, map and Unreleased. BLOCKED actionlint, cccc and codehygiene absent, used workflow assertions and manual inspection. NOT_RUN Linux, macOS, full scanner matrix and hosted CI. No further blocking findings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Canonical temporary directories and bounded identity checks preserve native diagnostics without verifying damaged reports. The read-only CI verifier now retains native coverage and writes module summaries without hosted publishing. Verified the 20 original failures locally on Windows. The runner's exact temporary spelling was not logged.
<!-- SECTION:FINAL_SUMMARY:END -->
