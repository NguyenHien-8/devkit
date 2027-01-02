---
id: DEV-84
title: Stabilize dashboard navigation and align coverage controls with Tasks
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T10:10:01Z'
updated_date: '2027-01-02T10:31:42Z'
field_updated_at:
  content: '2027-01-02T10:31:42.387Z'
  status: '2027-01-02T10:31:42.387Z'
labels: []
dependencies: []
ordinal: 786000
workflow_history:
  - at: '2027-01-02T10:10:02Z'
    status: In Progress
  - at: '2027-01-02T10:31:42Z'
    from: In Progress
    status: Done
    checked: {ac: [1], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Keep explorer selections and position stable and reuse native controls. Check tab and menu responsiveness.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Verify toolbar, menus, labels and scroll behavior with actual dashboard data.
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
PASS 132 focused web tests across UI library, task detail, Statistics, workspace overview and Tasks. Chrome source checks with local snapshots confirmed keyboard filters, stable selection and toolbar at 313px including empty results, light and dark modes. Profiled synchronous route scroll reset and per-row date formatting.

L2 Windows x64 b6a20644 + DEV-84 diff. PASS scoped Biome, bun --check (1224 files), git diff --check, bun run build, dist/devkit.exe --version 1.1.0. Reused focused DOM results above from implementation stages. Final layout verified in compiled Browser with Chrome on loopback: File list kept toolbar at 313px, route changes reset scroll, 340px viewport toolbar fit 288/288. No long animation frames observed on Overview, Statistics and Code Quality in final sample. DevKit Product: replacing synchronous scroll reset and deferring initial thumb measurements removed forced layout in sampled Tasks scripts. Opening 84 Tasks still had frames of 66-135ms. Profile list mounting separately before considering changes to rendering. Manual scoped review including stale results, route isolation and Unreleased entry. Optional cccc and codehygiene unavailable. NOT_RUN full suite, other platforms and remote CI.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Aligned coverage modes and filters with Tasks. Kept the explorer mounted during selection changes, ignored late responses, simplified chart and root labels and reduced synchronous work on dashboard navigation.
<!-- SECTION:FINAL_SUMMARY:END -->
