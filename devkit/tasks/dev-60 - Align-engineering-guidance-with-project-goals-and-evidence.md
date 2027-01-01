---
id: DEV-60
title: Align engineering guidance with project goals and evidence
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T13:02:45Z'
updated_date: '2027-01-01T13:15:12Z'
field_updated_at:
  content: '2027-01-01T13:15:12.031Z'
  status: '2027-01-01T13:15:12.031Z'
labels: []
dependencies: []
ordinal: 762000
workflow_history:
  - at: '2027-01-01T13:02:47Z'
    status: In Progress
  - at: '2027-01-01T13:15:12Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Align product direction and the internal workflow. Preserve existing runtime behavior, generated blocks, historical records and gates. Planning entities remain a target model only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Distinguish current capabilities and target planning hierarchy, goals, human control and two contexts
- [x] #2 Route all six Rules and thirteen Skills with one source per policy and preserve DEV-59 and verification gates
- [x] #3 Validate ten scenarios, effective four default checks, links, routing and protected content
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
Audit current guidance and capabilities. Align the manifesto, workflow, Rules, procedures and project defaults. Validate L0 scenarios and isolated CLI defaults, review and deliver.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DevKit Development. DEV-27, DEV-31, DEV-34 and DEV-59 provided the existing workflow and evidence safeguards. The guidelines skill imposed fixed line comparisons, broad clarification and an unbounded loop. Replaced these with outcome checks, selective escalation and recovery rules. Reviewed all 13 procedures and retained the 6 existing rule files. DEV-60 retains its original checklist. The revised defaults will be proven on a new isolated Task.

L0 on Windows x64 with Bun 1.5.0 at 380f17cd plus the scoped diff. PASS local link and policy checks across 24 Markdown files (233 references, 109 anchors, 17 incoming links), 6 Rules, 13 Skill routes and metadata, generated blocks, unchanged L0-L4 rows and CLI help for Task, Continuity and Quality. PASS isolated CLI task create/view with this config (four unchecked defaults), explicit override, independent project defaults and unchanged existing Task checklist. PASS isolated continuity start/run/resume in fresh processes with one test execution, portable evidence reusable then stale after changing the selected input, no replay. PASS 10 walkthroughs covering documentation, localized regression, multi-consumer feature, storage or MCP risk, environment diagnosis, recurring scanner cleanup, handoff, revised scope, missing optional plugins and local success without observed CI. Independent review found a missing search step for a mismatched Task ID. Corrected and checked the reuse path. Scoped diff reviewed. No changelog entry for internal guidance and repository-only defaults. NOT_RUN application suites, type check, Biome and build (no applicable source or artifact changes). No CI or release claim.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Aligned the Manifesto, engineering workflow, routing, Rules, Skills, technical references and four project defaults. Verified guidance and CLI fixtures at L0. The planning hierarchy remains a target model. No product or historical record changes.
<!-- SECTION:FINAL_SUMMARY:END -->
