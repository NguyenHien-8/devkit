---
id: DEV-82
title: Align Code Quality refresh icon and period selector
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T08:48:04Z'
updated_date: '2027-01-02T08:49:25Z'
field_updated_at:
  status: '2027-01-02T08:49:25.097Z'
  content: '2027-01-02T08:49:25.097Z'
labels: []
dependencies: []
ordinal: 784000
workflow_history:
  - at: '2027-01-02T08:48:05Z'
    status: In Progress
  - at: '2027-01-02T08:49:25Z'
    from: In Progress
    status: Done
    checked: {ac: [1], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine the two dashboard controls without changing toolbar dimensions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Refresh glyph is larger and Period moves left on desktop and narrow screens.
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
PASS scoped Biome, bun --check and git diff --check. Chrome source Browser at 1500 and 390 px confirmed 18 px icon within unchanged 32 px button and 12 px Period inset. Reviewed local styles and screenshots. Cosmetic adjustment only, no changelog or additional checks needed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Prevent header padding from shrinking the reload icon and inset the history period control.
<!-- SECTION:FINAL_SUMMARY:END -->
