---
id: DEV-77
title: Evaluate coverage gates and publish native reports
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T04:05:15Z'
updated_date: '2027-01-02T04:36:40Z'
field_updated_at:
  content: '2027-01-02T04:36:40.630Z'
  status: '2027-01-02T04:36:40.630Z'
labels: []
milestone: m-3
devkit_specification: .::spec-11#1ef4c4a5-d7b3-4d69-aeb7-be9206367ff5
dependencies: []
ordinal: 779000
workflow_history:
  - at: '2027-01-02T04:05:17Z'
    status: In Progress
  - at: '2027-01-02T04:36:40Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement Plan 6 through existing quality, evidence and reporting boundaries.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Resolve inherited gates with safe precedence, provenance and deterministic verdicts.
- [x] #2 Expose matching native CLI and CI reports with safe diagnostics and baseline selection.
- [x] #3 Preserve evidence safeguards, publishing isolation, PR freshness and independent collection.
- [x] #4 Verify local campaigns, workflows, rendering and regressions and update canonical docs.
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
Trace coverage policy and artifacts. Share effective gates and reports. Connect evidence, profiles, CI and safe PR publication. Verify fixtures and review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added cumulative gates and shared native reports. Existing measured scope and completeness protections retained. New patch and loss signals informational only. CI must keep verified and diagnostic packages separate and PR publishing isolated.

Independent review found baseline, artifact scope and stale selection risks. Isolated read-only baseline resolution, constrained summary fields, rejected self comparison and rechecked live profile identity. Missing required DOM now reports failure. Windows serial focused suites 147 passed, one platform skip and one timeout at 10.252s in concurrent Continuity CLI readers. That case passed alone in 9.346s with same bundle, six assertions and original 10s timeout. CI contracts 21 passed across targeted runs including synthetic PR, corrupt package, blocked bundle and comment VM. Dogfood 11 tests verified 711/1486 lines on DEV-77 working tree, checked four formats and rendered HTML and Markdown in Edge. Trial targets 1 and 100 produced pass and failure, no clean base meant unavailable info. Dirty installed tree is nonportable.

L3 on Windows x64 at 6233db63 plus scoped changes. PASS Bun lint (779 files), managed check:types, Biome and build, compiled smoke, quality help and historical report (expected exit 1, false verification, identical totals). Six focused suites yielded 148 distinct passing tests after the isolated retry and one POSIX skip. CI tooling contracts passed across affected runs. Checked the new documentation paths, reviewed the scoped diff and added an Unreleased entry. Same live Continuity process, Node 26.15.1, Bun 1.5.0, Biome 2.6.11, same installed tools, scripts and ignored inputs throughout managed checks. Only declared build output and Task bookkeeping followed checks. No cross-session reuse. Manual diff review where optional codehygiene unavailable. NOT_RUN hosted PR comment, Codecov upload, remote jobs, other targets and unaffected full suites. Product and Development finding: null for a known missing producer obscured failures. Normalized missing presence separately and tested retained diagnostics. No open blocking findings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Shared native coverage decisions, evidence references and offline reports across the quality CLI and CI. Verified scoped thresholds, failure diagnostics, baseline lineage, PR controls and compiled behavior locally. No new blocking percentage threshold.
<!-- SECTION:FINAL_SUMMARY:END -->
