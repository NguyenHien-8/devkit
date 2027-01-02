---
id: DEV-87
title: Preserve standalone page headers outside router context
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T11:33:44Z'
updated_date: '2027-01-02T11:39:26Z'
field_updated_at:
  status: '2027-01-02T11:39:26.791Z'
  content: '2027-01-02T11:39:26.791Z'
labels: []
dependencies: []
ordinal: 789000
workflow_history:
  - at: '2027-01-02T11:33:45Z'
    status: In Progress
  - at: '2027-01-02T11:39:26Z'
    from: In Progress
    status: Done
    checked: {ac: [1], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Repair six Settings regressions in Ubuntu job 165016644040 without changing route-specific header visibility.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Standalone Settings and routed page headers pass with existing assertions and unchanged CI gates.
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
Windows x64 working tree based on 789a23c8. bun run check passed with two existing ci-matrix warnings. bun run check:types and bun run build passed, compiled version 1.1.0. bun run test:focused --isolate --max-concurrency=1 ./tests/web ./tests/integration/quality-dashboard.test.ts passed 355/355. Final targeted web-ui-library and web-settings-save passed 15/15. GitHub Actions run 53285133882 job 165016644040 on d4339a47 failed six Settings tests. Reproduced 0/6 at PageHeader.tsx:70 in web-settings-save before fix. All original cases now pass, plus routerless, Settings, compact list and record route assertions. No CI workflow or test relaxation. Scoped self-review and Unreleased review complete. DevKit Product dogfooding found no additional blockers. Hosted Ubuntu rerun not performed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Guarded the route-dependent header component so standalone Settings works without a router and compact routes retain their behavior.
<!-- SECTION:FINAL_SUMMARY:END -->
