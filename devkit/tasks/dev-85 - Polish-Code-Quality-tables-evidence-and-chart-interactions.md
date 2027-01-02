---
id: DEV-85
title: Polish Code Quality tables, evidence and chart interactions
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T10:58:17Z'
updated_date: '2027-01-02T11:08:14Z'
field_updated_at:
  content: '2027-01-02T11:08:14.808Z'
  status: '2027-01-02T11:08:14.808Z'
labels: []
dependencies: []
ordinal: 787000
workflow_history:
  - at: '2027-01-02T10:58:18Z'
    status: In Progress
  - at: '2027-01-02T11:08:14Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine only the Code Quality Browser experience and check all six tabs for layout and interaction defects.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Reload follows Filter without a global reset. Tables fit their rows and explorer controls stay in place.
- [x] #2 Charts show unobstructed details. Snapshot and test evidence keep trust context and readable details. Verify narrow and desktop layouts across tabs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Confirm the Task goal, acceptance criteria and applicable quality gates
- [x] #2 Record evidence, limitations and required reviews and reconcile any active checkpoint
- [x] #3 Inspect the scoped diff, preserved behavior, documentation and changelog impact
- [x] #4 Assess actionable dogfooding findings and confirm all mandatory completion criteria in docs/development/rules/verification.md
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DEV-84 reserved scroll space inside the table and clipped short-page menus. Moved the scroll reserve outside the border and let the shell handle page scrolling. Chart details now occupy a separate area. Evidence remains available with labelled fields. Regression first failed on Clear filters then passed. Local Chrome confirmed all six views on desktop and mobile. Added recovery for empty periods.

L2 Windows x64 d4339a47 + DEV-85. PASS bun run check (2 existing warnings in scripts/ci/tests/ci-matrix.test.cjs lines 213,219), bun run check:types, bun run test:focused --isolate web-ui-library (7, serial) and quality-dashboard integration (5), bun run build, dist/devkit.exe --version 1.1.0 and git diff --check. Local Chrome light and dark across six tabs. Compiled Browser: zero internal excess height for Modules and empty rows, group selection stable at 328px, no legend or chart overlap at 320/390/900/1350px across all three modes. Keyboard selection, last policy option, no test matches and recovery from missing snapshot checked. Long tooltip paths keep the filename in two lines. Manual scoped review and Unreleased update. NOT_RUN other browsers, platforms, full suite or CI. No publication requested.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved reload beside Filter and removed global clear. Fixed cropped menus, table bounds, empty-period recovery and chart hover layout. Grouped evidence and labelled snapshot identifiers without changing measurement or backend contracts.
<!-- SECTION:FINAL_SUMMARY:END -->
