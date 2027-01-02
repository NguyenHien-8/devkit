---
id: DEV-79
title: Unify coverage and test analytics in the Code Quality dashboard
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T06:31:39Z'
updated_date: '2027-01-02T07:15:57Z'
field_updated_at:
  content: '2027-01-02T07:15:57.132Z'
  status: '2027-01-02T07:15:57.132Z'
labels: []
milestone: m-3
devkit_specification: .::spec-13#a0c34cb0-90d2-412d-957d-4690ec55e4a0
dependencies: []
ordinal: 781000
workflow_history:
  - at: '2027-01-02T06:31:41Z'
    status: In Progress
  - at: '2027-01-02T07:15:57Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4, 5], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement Plans 8.1 to 8.5 together and address the Windows rename regression.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Recover transient index lock contention without compromising ownership.
- [x] #2 Persist bounded redacted test results and analyze comparable history.
- [x] #3 Expose consistent read-only scoped query and digest-bound source via CLI, MCP and Browser.
- [x] #4 Deliver accessible dashboard navigation and six integrated views.
- [x] #5 Validate real and fixture data, rendering, performance, review and distribution.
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
First reproduce the Windows lock failure. Extend test collection and private storage, then build query services, integrate interfaces and verify real measurements and rendered layouts.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
CI run 53256378422 Windows failed at mkdir with EPERM rather than EEXIST. Fault injection failed before the fix. Retry only Windows mkdir within the existing lock budget, propagate persistent denial. Bun focused auto-commit and file-lock suites passed 22 including separate commits and staged data. Logs cannot identify an external handle holder.

Persisted a real Bun coverage and JUnit run through the CLI. Query returned eleven named test cases with timings, 720 of 1496 measured lines and 76 of 111 functions. Source inspection resolved the expected file. Dashboard contracts shared by CLI Browser and MCP.

Windows 720378f in this checkout. Focused isolated quality, CLI, MCP, ownership, lock and auto-commit regressions 153 passed, one Unix-only skip. Serial Browser 61 passed. Architecture with scanner upgrades 534 passed, three conditional skips. CI contracts 21 passed. Independent review identified false values, context and source-access risks. Corrected them and verified the dashboard integration against real Bun and Git, three tests with 39 assertions. Updated guides and map.

Real DevKit Bun dogfood 11 cases, 735 of 1514 lines, 76 of 111 functions. CLI saved query 252 to 406 ms across five views on this host. Chrome loopback keyboard chart drill-down, sort, filter, source navigation, back and forward, cases, snapshot retention, changes, gates, provider and configuration pages and empty branch verified. Mobile nav adapted to two rows after inspection. Added focused long-history and warm-cache corruption regression passed with 40 x 10000 case fixture in 1117 ms including Git and Bun setup.

PASS Windows x64 managed types, Biome and build via continuity session, Bun lint (800 files), smoke-compiled-build.ts and compiled quality query v1. SHA256 987b1d353f74e37b01f2960f117e5f8f31f112289bde41b7b191c26be066710c. Chrome with external requests denied, 1500x980 and 390x844 dark and light, six visible tabs and stale response protection. Compiled loopback median of five warm requests including JSON parsing measured 43 ms for coverage (8480 B) and 20 ms for tests (7804 B). Manual scoped diff and independent review completed. Unreleased and architecture map updated. No remaining blocking finding. NOT_RUN Linux, macOS, new native provider qualification or full unrelated suites. Existing provider limitations remain. Optional cccc and codehygiene unavailable, branches reviewed manually. Only task bookkeeping changed after managed checks in this session with unchanged tool installation, settings, ignored inputs and build artifact. Evidence remains nonportable.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added separate private test observations and shared read-only queries for CLI, MCP and the local Browser. The dashboard links coverage, measured source, revisions, cases and policy evidence. Windows lock creation now tolerates transient access denial within existing limits. Verified on Windows with real DevKit data, isolated fixtures and the compiled executable.
<!-- SECTION:FINAL_SUMMARY:END -->
