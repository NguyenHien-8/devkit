---
id: DEV-86
title: Scope quality actions and clarify configuration and chart paths
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T11:25:44Z'
updated_date: '2027-01-02T11:38:50Z'
field_updated_at:
  content: '2027-01-02T11:38:50.544Z'
  status: '2027-01-02T11:38:50.544Z'
labels: []
dependencies: []
ordinal: 788000
workflow_history:
  - at: '2027-01-02T11:25:45Z'
    status: In Progress
  - at: '2027-01-02T11:38:50Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Tailor controls to the data each Code Quality view reads. Make effective policy, repository settings and deep chart paths readable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Use meaningful filter and reload controls without empty toolbar rows. Preserve applicable selection and recovery behavior.
- [x] #2 Verify effective rules, gates, nested values and long paths across chart modes and screen sizes.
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
Browser source smoke passed across six tabs. Checked full-coverage policy and deep chart path in Dark. The requested Ubuntu investigation separately reproduced all six Settings failures.

Windows x64 working tree based on 789a23c8. bun run check passed with two existing ci-matrix warnings. bun run check:types and bun run build passed, compiled version 1.1.0. bun run test:focused --isolate --max-concurrency=1 ./tests/web ./tests/integration/quality-dashboard.test.ts passed 355/355. Final targeted web-ui-library and web-settings-save passed 15/15. Compiled Chrome smoke covered actions across all six tabs and full-coverage settings. Confirmed non-overlapping SVG tooltips across three chart modes, Dark 1400px and Light 375/1080px responsive inspection. Final focused checks followed removal of a duplicate module name in gate origin. No backend or API changes. Scoped self-review and Unreleased review complete. DevKit Product dogfooding found no additional blockers. Hosted Ubuntu rerun not performed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Scoped dashboard actions to each tab, clarified effective configuration and separated chart filenames from paths.
<!-- SECTION:FINAL_SUMMARY:END -->
