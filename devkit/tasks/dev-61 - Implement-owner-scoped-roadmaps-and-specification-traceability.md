---
id: DEV-61
title: Implement owner-scoped roadmaps and specification traceability
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T13:31:11Z'
updated_date: '2027-01-01T14:26:51Z'
field_updated_at:
  status: '2027-01-01T14:26:51.067Z'
  assignee: '2027-01-01T13:31:27.312Z'
  content: '2027-01-01T14:26:51.067Z'
labels: []
devkit_specification: .::spec-1#b0a30d7d-b019-4e4a-a6c3-a3f793528b9c
dependencies: []
ordinal: 763000
workflow_history:
  - at: '2027-01-01T13:31:13Z'
    status: To Do
  - at: '2027-01-01T13:31:27Z'
    from: To Do
    status: In Progress
  - at: '2027-01-01T13:48:10Z'
    checked: {ac: [1]}
  - at: '2027-01-01T13:48:11Z'
    unchecked: {ac: [1]}
  - at: '2027-01-01T14:19:30Z'
    checked: {ac: [1, 2], dod: [1]}
  - at: '2027-01-01T14:26:51Z'
    from: In Progress
    status: Done
    checked: {ac: [3, 4], dod: [2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement collaborative local-first Roadmap to Milestone to Specification to Task planning, preserving existing workflows, scope security and product versions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Stable Markdown identities and revision-safe owner-local planning with lifecycle checks, optional links and no silent migration
- [x] #2 Derived progress, dependencies, impact and evidence reassessment without altering completed work
- [x] #3 Shared Core, CLI, authorized MCP and existing consumer compatibility
- [x] #4 Exercise isolated workflows, bounded adoption, guidance, L3 verification and review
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
Trace record, scope, revision and access boundaries. Implement additive records, hierarchy and derived progress. Connect existing surfaces. Verify isolated data, dogfood, document and qualify.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Traced allocation, task locking, milestone links, content references, dependency readiness, scope grants and command adapters. Implemented additive Markdown records, planning CLI and MCP, evidence claims and task links. Windows sandbox denied atomic fixture links before tests. With native filesystem access, 5 isolated integration tests passed with 44 assertions. Incremental type check passed. Review and final gates pending.

Independent review exposed gaps around milestone deletion, dependency reopening, MCP cancellation, metadata preservation and commit scope. Added guards and regressions. Corrected fixture expectations and enabled auto-commit explicitly. Overlapping Windows runs hit timing failures. In isolation at the unchanged CI timeout, 12 planning cases and 62 milestone, workspace, flow and translation cases passed. Platform run then exposed a misplaced strict-reader guard and a stale Bun.write test seam after switching milestone creation to atomic publication. Moved strict enumeration to planning reads and instrumented real stores with an additional persisted-ID assertion. Awaiting focused retest.

Dogfooding after isolated hierarchy and authority checks: linked only DEV-61 to spec-1 using its exact revision. The new owner-local view found one open task, eight remaining checklist items and missing evidence. No roadmap, release or historical record created. The first platform run reported 779 pass, 35 skips and six failures from the strict filter and retired write seam. Regressions also caught a Windows replacement pin counted as a foreign link. The guard now validates the owned temporary inode, keeping independent hard links forbidden. 127 targeted tests passed including atomic writes, TUI and MCP. Bun lint, Biome and full type checks passed. Final platform and executable verification pending.

L3 Windows x64, Bun 1.5.0, f076b1a8 plus DEV-61 working changes. PASS bun run check (231 repository-wide infos, none on the 58 touched TS/TSX files), bun run check:types (1,144 Core files, Engine and scanner checks). PASS CI-prepared bundle with bun run test:platform (786 passed, 35 native skips, no failures across 43 files, including all 14 planning tests), test:archive-links (4), Node profile discovery (4), CLI JSON, list and board regressions (73). Prior focused passes retained for unchanged behavior: workspace milestones, translations and flow (62), serial DOM, API, publication and search. The one remaining focused Windows hard-link failure passed after checking the replacement pin identity. Independent review findings on integrity, readiness, permissions, persistence and rollback were addressed. Manual branch and diff inspection substituted for unavailable optional cccc and codehygiene. Verified 11 local links and unchanged protected instructions, configuration and dependency lock. Updated Unreleased and Architecture Map.

PASS Continuity build via bun run build. SHA-256 0444706c0f1d552f4b0a1f6fd99a3b30b9c3f9596b4d0c0145eb438cc27eed57. PASS compiled smoke-compiled-build.ts, CLI hierarchy, help, External Storage ownership and MCP planning access. MCP correctly rejected the display name, then succeeded with the registered key. Same live session only: installed dependencies are not portable evidence. No install, environment or source change during verification. Task progress does not feed this build. NOT_RUN Linux, macOS and Ubuntu-only full suite, including Expect. Interactive narrow TUI verified using a headless keystroke harness. Planning summaries are owner-local. Cross-owner milestone links remain separately inspectable. No automatic attestation or release. Development finding: patching Bun.write could not observe atomic staging and caused a timeout. Replaced it with a deterministic barrier on the real store and verified both persisted IDs. Product finding: the Windows retry created a legitimate temporary link. Guard now verifies that link and rejects extra aliases.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented owner-scoped Roadmaps and Specifications, pinned milestone and task links, dependency-aware progress and explicit evidence reassessment. Verified native CLI, authorized MCP, Browser and TUI consumers and the compiled Windows executable. Linked only DEV-61 to spec-1 after isolated verification.
<!-- SECTION:FINAL_SUMMARY:END -->
