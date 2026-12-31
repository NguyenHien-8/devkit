---
id: DEV-27
title: Unify DevKit engineering rules, skills and technical standards
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T06:11:00Z'
updated_date: '2026-12-31T06:20:14Z'
field_updated_at:
  content: '2026-12-31T06:20:14.073Z'
  status: '2026-12-31T06:17:24.069Z'
labels: []
dependencies: []
ordinal: 729000
workflow_history:
  - at: '2026-12-31T06:11:01Z'
    status: In Progress
  - at: '2026-12-31T06:17:23Z'
    checked: {ac: [1, 2, 3], dod: [1, 2]}
  - at: '2026-12-31T06:17:24Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Give agents a selective entry point for DevKit engineering. Documentation only. Preserve the existing workflow and product.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Route agents to authoritative rules and technical references without conflicting workflow instructions.
- [x] #2 Provide reusable skill instructions for all requested engineering activities.
- [x] #3 Verify paths and commands against source without running application checks or builds.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Review instruction consistency and verify linked files against the checkout
- [x] #2 Confirm only instructions, documentation and this task changed
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Trace the current policies and implementation contracts. Separate rules from procedures and source references. Inspect links, command definitions and representative selection paths.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checked the board. DEV-10 and DEV-26 are completed prerequisites with different scope. No open dependency.

Reviewed the map, scope tree, API, MCP grants, record locks, engine adapter, script manifests and CLI options. Checked 119 local links and anchors across 25 Markdown files, 12 skill entry points and unchanged managed instruction blocks. Reviewed read-only research, task resumption, plan replacement and release readiness boundaries. Git diff whitespace review passed. The Windows checkout stores the Claude skills symlink as text, so AGENTS links directly to the canonical files. No changelog entry for contributor-only documentation. Application checks and builds excluded by request. Delivery remains local because the build prerequisite was excluded.

Follow-up delivery authorized after documentation review. All 119 internal links resolved and 12 skill entries checked. Agent instruction integration on Windows passed 14 tests with 1 skipped and no failures. Windows x64 build, compiled v1.1.0 smoke and Architecture export passed. This supersedes the earlier local-only delivery note.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Established selective engineering guidance with six rules, twelve procedures and source-linked technical standards. Task and main delivery policy stays in CONTRIBUTING. Verified documentation scope without executing product checks or changing runtime behavior.
<!-- SECTION:FINAL_SUMMARY:END -->
