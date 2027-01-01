---
id: DEV-53
title: Handle Windows file contention during scanner fixture cleanup
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T07:05:52Z'
updated_date: '2027-01-01T07:09:39Z'
field_updated_at:
  status: '2027-01-01T07:09:39.013Z'
  content: '2027-01-01T07:09:39.013Z'
labels: []
dependencies: []
ordinal: 755000
workflow_history:
  - at: '2027-01-01T07:05:55Z'
    status: In Progress
  - at: '2027-01-01T07:09:39Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Resolve Windows ARM64 job 164433883254 cleanup failure without rerunning scans or hiding permanent errors.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retry temporary Windows sharing errors during packaged scanner cleanup with a strict bound and keep all scanner checks intact.
- [x] #2 Verify real locked files and packaged TypeScript on Windows, including failure propagation.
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
Identify the failing scanner boundary, reproduce a real Windows sharing violation, share bounded cleanup across packaged fixtures and verify the original TypeScript qualification and failure paths.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DevKit Development — GitHub Actions job 164433883254 on e60cdd47ddeb370cd7c5c313a5d84ee696ff63ab, Windows 11 ARM64. Fresh checkouts passed 24 cases and failed TypeScript in finally at scanner-fresh-checkout.test.ts line 154 with EBUSY -4082. The log does not identify the open handle. The runner awaited the child and both streams but attempted recursive removal only once. A Win32 handle sharing reads and writes but denying delete reproduced exactly that error on Windows x64 Bun 1.5.0. Bun rm with maxRetries 5 also failed after 2.4 ms. Use the existing compiled fixture retry approach for temporary package and smoke directories, restrict retries to Windows contention errors and retain the five-second bound. No scanner rerun, assertion, qualification selection, timeout or production change.
PASS Windows x64 regression after the transient handle closed. Separate persistent handle experiment propagated EBUSY at 5001 ms and invalid path errors propagated immediately. PASS bun run check, bun run check:types, bun run build and bun scripts/architecture/qualify-scanners.ts with the built executable and typescript. All 37 selected cases and the original fresh checkout case passed, including package build, followed by CLI smoke. PASS 3 scanner plan cases and 1 compiled scanner test. Manual scoped review of test-only cleanup and error propagation. No new changelog entry for internal test fixture housekeeping. No active checkpoint. NOT_RUN Windows ARM64, other native targets or hosted rerun. Stop after push.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Shared bounded Windows cleanup across packaged scanner fixtures. Reproduced the original sharing violation and verified transient recovery, persistent failure and TypeScript qualification on Windows x64.
<!-- SECTION:FINAL_SUMMARY:END -->
