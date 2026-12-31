---
id: DEV-34
title: Scope evidence reuse and streamline agent verification
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T12:48:44Z'
updated_date: '2026-12-31T12:53:47Z'
field_updated_at:
  status: '2026-12-31T12:53:47.627Z'
  assignee: '2026-12-31T12:49:41.854Z'
  content: '2026-12-31T12:53:47.627Z'
labels: []
dependencies: []
ordinal: 736000
workflow_history:
  - at: '2026-12-31T12:48:45Z'
    status: To Do
  - at: '2026-12-31T12:49:41Z'
    from: To Do
    status: In Progress
  - at: '2026-12-31T12:53:47Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine the DevKit engineering workflow after DEV-33. Preserve the CLI contract, explicit execution authority, and all verification gates.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Differentiate conditional same-task reuse and strict cross-session reuse with concrete input checks
- [x] #2 Show compact JSON inspection with a private full report, optional coverage and visible failure status
- [x] #3 Route task lookup and context by need and require revalidation of affected hook changes
- [x] #4 Verify references and workflow examples, build and compare the committed tree before push
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Scope the reuse rule and unchanged CLI contract, route task discovery and skills, then exercise success and failure projections and hook invalidation in isolation. Check local references, build Windows and compare the reviewed tree to the commit before publication.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Local main dc7b7b7 plus DEV-34, Windows x64. L0 workflow and documentation review plus requested build. PASS known task view, filtered search, native task flow JSON, eight changed local links and anchors, protected AGENTS block, git diff --check. Reviewed cases for same-session notes-only changes, uncertain installed inputs, new HEAD and handoff. Retain only demonstrated unchanged inputs within a task. Other cases require fresh affected checks or strict portable evidence. No CLI flags, policy in other projects or gates changed.

PASS PowerShell 7.7 filtered report example on actual quality-reports unit tests, deliberate failing test (exit 1, error retained) and isolated profile. Full JUnit remained outside source. PASS temporary Git hook changed code.ts, saved tree detected it, affected Biome check passed, subsequent unchanged tree matched. PASS bun run build and Windows v1.1.0 executable help and quality test --file tests/unit/quality-reports.test.ts --allow-execution --coverage --json (8 passed, JUnit and LCOV present, verified true, reusable false). Self-reviewed scoped diff. NOT_RUN full suites, other OS builds and TypeScript checks for guidance-only edits. No changelog entry for internal workflow and example changes. Compare the staged tree with the real commit as a pre-push guard.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Documented bounded reuse within a single task and session, strict portable evidence, compact private report inspection and targeted revalidation after hook changes. Removed redundant discovery steps while preserving task ownership and verification gates.
<!-- SECTION:FINAL_SUMMARY:END -->
