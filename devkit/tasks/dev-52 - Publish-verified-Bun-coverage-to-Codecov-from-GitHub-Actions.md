---
id: DEV-52
title: Publish verified Bun coverage to Codecov from GitHub Actions
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T06:26:15Z'
updated_date: '2027-01-01T06:31:05Z'
field_updated_at:
  status: '2027-01-01T06:31:05.360Z'
  content: '2027-01-01T06:31:05.361Z'
labels: []
dependencies: []
ordinal: 754000
workflow_history:
  - at: '2027-01-01T06:26:18Z'
    status: In Progress
  - at: '2027-01-01T06:31:05Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Reuse the full-profile LCOV aggregate, retain unverified native reports in Actions and isolate upload authorization.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Upload only successful revision-matched aggregate coverage with least privilege and no new test pass.
- [x] #2 Document Codecov status scope, exclusions and setup and test rejection paths without weakening gates.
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
Reuse the existing full profile artifact in a separate job with GitHub OIDC. Bind validation to the tested checkout and preserve raw scanner diagnostics. Check upload selection and failure paths offline.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
L3 CI permission boundary at 2d6d96e0, Windows x64, Bun 1.5.0. Both — the full exporter already provides a compatible LCOV line union and digest. Searching the workspace would also pick up duplicate passes and unverified reports. Use one explicit aggregate, no discovery or plugins, and show counts outside the denominator in the job summary. Trusted pushes and same-repository PRs only. Use the tested SHA including PR merge commits. Project and patch results are informational. Service errors warn, validation errors fail. Existing test and release gates remain intact.
PASS node --test scripts/ci/tests/*.test.cjs (17), then final ci-matrix and ci-trust (10) after hardening author checks and rejecting malformed counts. PASS temporary three-pass Bun full-profile export through actual inline validation with one shared line counted once and one unmeasured file. PASS local YAML parsing, actionlint 1.7.12 and bun run check (1624 files, zero warnings or errors). Checked action inputs and commit pins from official GitHub releases. Independent read-only review PASS after both findings resolved. Updated Unreleased and quality guide. Included user-authorized tokenless badge. No active checkpoint. NOT_RUN external upload, hosted checks, full repository rerun and Codecov App configuration. Verify service acceptance separately after rollout. User requested stopping after push.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a dedicated OIDC Codecov uploader for verified aggregate LCOV, informational project and patch checks, a public badge and regression tests for rejected artifacts.
<!-- SECTION:FINAL_SUMMARY:END -->
