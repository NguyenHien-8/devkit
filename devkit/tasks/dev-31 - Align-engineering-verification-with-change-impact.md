---
id: DEV-31
title: Align engineering verification with change impact
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T10:36:22Z'
updated_date: '2026-12-31T10:41:41Z'
field_updated_at:
  status: '2026-12-31T10:41:41.963Z'
  content: '2026-12-31T10:41:41.963Z'
labels: []
dependencies: []
ordinal: 733000
workflow_history:
  - at: '2026-12-31T10:36:24Z'
    status: In Progress
  - at: '2026-12-31T10:41:41Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make local verification, builds, evidence reuse and review proportional to risk while retaining Task-based delivery and all mandatory safeguards.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One linked rule covers L0-L4, escalation, conditional builds, reuse, review, recovery and stopping.
- [x] #2 Entry points, skills and future Task defaults apply the rule without changing generated instructions or historical evidence.
- [x] #3 Validate representative decisions, references, native defaults and unchanged CI gates.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Compare active guidance. Centralize decisions in the verification rule and align callers. Exercise L0-L4 scenarios and verify defaults on an isolated project before delivery.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows x64, Bun 1.5.0, base 512fcbe26418e1bbe8753b882f754263928a3156 plus DEV-31 working changes. L0 PASS. Self-review traced the entry points to one verification rule and the CLI evidence contract. Inline Bun and Git checks resolved 127 local links including 50 anchors, validated 12 skill headers, package commands and unchanged generated instructions. Only definition_of_done changed in the parsed project config. Manifesto, historical Tasks, source, test discovery and CI files unchanged. git diff --check passed.

PASS in a disposable project using the exact config. Source CLI task create copied all three defaults. Editing to Done refused unchecked items 1, 2, 3 without applying changes and succeeded with --check-dod 1,2,3. DEVKIT_TEST_SKIP_DOM_PRELOAD=1 bun test --isolate --timeout=10000 ./tests/integration/task-workflow-history.test.ts ./tests/cli/config-commands.test.ts -t "Definition of Done defaults" passed 2 tests, 7 expectations.

Policy walkthrough PASS. L0 contributor text requires link and consistency checks. L1 local path helper selects check, check:types and code-path.test.ts. L2 CLI output adds command integration and error cases such as cli-json-watch.test.ts. L3 a single shared lock change escalates to affected profiles, competing writers, failure recovery and independent review, expanding to full if uncertain. L4 embedded asset changes require builds and smoke checks on all affected targets even for Markdown. Release approval remains separate.

Reuse walkthrough PASS. A verified reusable pass with identical inputs and environment covers the same scope. A changed dependency invalidates affected consumers, a revision change invalidates revision-bound results and a repeated failure needs a discriminating check. PASS bun run quality:plan:full and quality:plan:platform discovery with isolated architecture 108, parallel Core 119, serial DOM 19 and platform 40 files. NOT_RUN full suites, lint, types and executable build. No covered source or shipped artifact changed. No changelog entry for internal guidance and repository-only Task defaults.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Centralized impact selection, conditional builds, evidence reuse, review and stopping rules. Aligned contributor and agent guidance and future Task defaults while preserving existing records and independent CI gates.
<!-- SECTION:FINAL_SUMMARY:END -->
