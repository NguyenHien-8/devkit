---
id: DEV-80
title: Align Browser backgrounds with built-in Light and Dark themes
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T07:42:32Z'
updated_date: '2027-01-02T07:48:50Z'
field_updated_at:
  status: '2027-01-02T07:48:50.169Z'
  content: '2027-01-02T07:48:50.169Z'
labels: []
dependencies: []
ordinal: 782000
workflow_history:
  - at: '2027-01-02T07:42:34Z'
    status: In Progress
  - at: '2027-01-02T07:48:50Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Align shared Browser background roles to the read-only Orca CSS reference while preserving DevKit identity and theme preferences.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Neutral chrome, content, panels and interactions follow the reference across both themes.
- [x] #2 Verify contrast, theme persistence, UI checks and compiled Browser.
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
Windows x64 f48d4545. Read Orca de2fd7aa00c built-in shell and worktree sidebar values. The stronger #404040 neutral gives blocked text 4.11 to 1, so shared hover uses #353535 for 4.86 to 1. PASS focused serial Browser 65 and Architecture theme 4. PASS bun run check (two existing CI matrix warnings), check:types and build, compiled v1.1.0. Verified chrome and main backgrounds on 11 Sidebar destinations per theme via Chrome, inspected Settings in both modes, checked search popover and reload. Manual scoped review and Unreleased update complete. No blocking finding. Other platforms and unrelated suites NOT_RUN.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Separated frame, navigation and main content colors. Aligned shared surfaces, Markdown, borders and the native dark map background. Retained DevKit branding, layout and theme preferences.
<!-- SECTION:FINAL_SUMMARY:END -->
