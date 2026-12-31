---
id: DEV-35
title: Validate Bun CI metadata and preserve diagnostics and submodule evidence
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T12:59:44Z'
updated_date: '2026-12-31T13:08:49Z'
field_updated_at:
  status: '2026-12-31T13:08:49.163Z'
  assignee: '2026-12-31T12:59:49.666Z'
  content: '2026-12-31T13:08:49.163Z'
labels: []
dependencies: []
ordinal: 737000
workflow_history:
  - at: '2026-12-31T12:59:47Z'
    status: To Do
  - at: '2026-12-31T12:59:49Z'
    from: To Do
    status: In Progress
  - at: '2026-12-31T13:08:49Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Correct DEV-33 regressions without changing report scope, counts or execution safeguards.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Accept the native Bun CI metadata envelope and reject malformed, misplaced or conflicting report content
- [x] #2 Detect ignored Git submodule changes and deny reuse for unverified gitlinks
- [x] #3 Preserve raw output and terminal results when reading or validating JUnit or LCOV fails
- [x] #4 Exercise affected paths with and without GitHub Actions variables and build the Windows executable
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Check native artifacts and reproduce before edits. Separate terminal interpretation, bounded artifact reads and validation. Account for index gitlinks and test ordinary, CI, malformed and hidden-change cases before delivery.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows x64 Bun 1.5.0, main 6e5895f plus DEV-35. Retrieved Ubuntu and Windows artifacts from CI 52966206639 for dc7b7b7. The same seven cli-quality failures appeared in both. Before the fix the CLI bundle with GitHub Actions variables reproduced all seven (23 passed, 7 failed). Real file-suite metadata and ignore=all fixture both failed on previous code. Independent review found conflicting metadata across files and misplaced properties after empty child suites. Both new cases failed before correction and passed afterwards.

PASS bun test --isolate --timeout=10000 tests/cli/cli-quality.test.ts tests/unit/quality-reports.test.ts with CLI bundle in ordinary Windows and simulated Actions environment (34/34, 153 assertions each, CI used --parallel=1 --max-concurrency=1 --reporter=junit). Replayed four original reports through validateJUnit including 725 Windows, 2153 Ubuntu Core, 534 Architecture and 342 DOM results, preserving failure counts. PASS bun run check, bun run check:types (8325 files plus engine), bun run build, Windows v1.1.0 CLI quality test with CI metadata and LCOV (10/10). Self-reviewed scoped diff, local links, protected blocks and Unreleased update. Manual branch review where cccc and codehygiene were unavailable. BLOCKED native Linux execution here (no Ubuntu distribution or running Linux daemon). NOT_RUN full platform suites and remote CI.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Accept Bun file-suite CI metadata with strict location and consistency checks. Preserve terminal output, findings and independent report diagnostics on malformed data. Detect ignored submodule edits and withhold certification for unverified nested worktrees without recursively hashing repositories.
<!-- SECTION:FINAL_SUMMARY:END -->
