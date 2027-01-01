---
id: DEV-42
title: Integrate dogfooding and continuous improvement into Task completion
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T00:09:02Z'
updated_date: '2027-01-01T00:11:30Z'
field_updated_at:
  status: '2027-01-01T00:11:30.064Z'
  content: '2027-01-01T00:11:30.064Z'
labels: []
dependencies: []
ordinal: 744000
workflow_history:
  - at: '2027-01-01T00:09:05Z'
    status: In Progress
  - at: '2027-01-01T00:11:30Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use DevKit capabilities during development and turn observed friction into actionable Task evidence without new reporting work or scope expansion.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Route repository guidance and default completion criteria to one rule for using native capabilities and assessing findings.
- [x] #2 Distinguish Development, Product and shared findings with evidence, impact, cause and action. Address authorized defects, defer unrelated ideas and reuse recurring findings.
- [x] #3 Validate a successful Task, in-scope defect, deferred improvement and recurrence, plus the effective default in isolation.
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
DevKit Development. The old default checklist covered verification, records and delivery but lacked a prompt to connect observed friction across Tasks. Added one reference to the completion rule. No extra report or automatic follow-up work.

Both, deferred. Local Task search for EPERM linked DEV-36 and DEV-41 Windows rename failures. They interrupted record writes in tests and caused repeated verification. DEV-12 involved symlink creation and does not establish the same cause. The process holding the files remains unknown. If authorized, trace handles around record replacement during a failing run and compare a successful control before changing shared storage. No product defect confirmed or storage change authorized here.

L0 Windows on 957fa68 plus scoped diff. PASS source CLI config get definitionOfDone --json and four isolated Task simulations using create, edit and search. Confirmed all four defaults, clean completion without retrospective notes, an in-scope correction, deferral without extra Task creation and a recurring reference without changing prior records. PASS self-review, 11 changed links and anchors, generated blocks, policy and stop conditions. Scenarios exercise recording and lookup, not automated enforcement. Search used local records, remote ref refresh unavailable. NOT_RUN application suites, type check, lint and build because no runtime, build or lint-covered inputs changed. No changelog entry for repository-only guidance and default checklist.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Integrated a single dogfooding rule with repository routing, recovery, implementation and debugging skills, and new DevKit Task defaults. Reuse evidence, fix verified defects in scope and stop after required gates.
<!-- SECTION:FINAL_SUMMARY:END -->
