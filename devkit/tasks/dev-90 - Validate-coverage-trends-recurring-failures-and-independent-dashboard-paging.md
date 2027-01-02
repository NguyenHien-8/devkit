---
id: DEV-90
title: Validate coverage trends, recurring failures and independent dashboard paging
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T13:26:31Z'
updated_date: '2027-01-02T13:40:56Z'
field_updated_at:
  status: '2027-01-02T13:40:56.351Z'
  assignee: '2027-01-02T13:26:48.963Z'
  content: '2027-01-02T13:40:56.351Z'
labels: []
dependencies: []
ordinal: 792000
workflow_history:
  - at: '2027-01-02T13:26:35Z'
    status: To Do
  - at: '2027-01-02T13:26:48Z'
    from: To Do
    status: In Progress
  - at: '2027-01-02T13:40:56Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Keep incompatible snapshots and ambiguous test cases out of conclusions while allowing deep explorer pages without widening history limits.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Coverage trends share observation checks and Git lineage, retaining provider constraints and reasons for gaps.
- [x] #2 Only eligible test cases receive recurring status and duplicates receive no history.
- [x] #3 Explorer pagination works to 100000 files without increasing the analysis offset cap.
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
Reproduced false recurrence, dirty coverage plotted at 100%, divergent coverage plotted at 0% and deep analysis rejection on 534bcdb8. After the fixes 5 focused cases passed with 60 assertions. Real Git branches and stored snapshots kept compatible repeats, returned explicit gap reasons and bounded Explorer pages for 10001, 50000 and 100000 paths. Windows x64 check and types passed, build 1.1.0 returned an empty page at 10020 on the local 3618-file snapshot with two dirty-worktree trend gaps and raw counts preserved.

Windows x64 working tree based on 534bcdb8. bun run check passed with two warnings. bun run check:types and bun run build passed, compiled version 1.1.0. Bun 1.5.0 with CI CLI bundle, bun run test:platform passed 875, skipped 35 and failed 0 across 49 files including both changed integration suites, 4313 assertions. git diff --check passed. Large page tests use generated excluded inventory paths in the native snapshot. No changes to history bounds or evaluation policy. Other OS profiles not run. Scoped self-review and Unreleased review complete. DevKit Product dogfooding found no additional blockers.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Shared coverage observation and Git ancestry checks with trend queries, recorded reasons for gaps, prevented invalid recurrence and duplicate attribution, and decoupled Explorer pagination from analysis limits.
<!-- SECTION:FINAL_SUMMARY:END -->
