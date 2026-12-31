---
id: DEV-37
title: Show DEVKIT in the terminal ASCII logo
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T14:21:19Z'
updated_date: '2026-12-31T14:23:35Z'
field_updated_at:
  status: '2026-12-31T14:23:35.783Z'
  content: '2026-12-31T14:23:35.784Z'
labels: []
dependencies: []
ordinal: 739000
workflow_history:
  - at: '2026-12-31T14:21:21Z'
    status: In Progress
  - at: '2026-12-31T14:23:35Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace only the lettering in DEVKIT_ASCII_LOGO_LINES, preserving the existing block and shadow design.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 CLI and TUI share a six-row DEVKIT logo with unchanged colors and surrounding content.
- [x] #2 Verify focused terminal output and the compiled executable.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows x64 on 693d29a. PASS bun run check, bun run check:types, bun test --isolate for cli-root-entry (3 passed, 1 PTY skip) and the tui-app-shell Splash and Guides case (1 passed). PASS bun run build. Inspected dist/devkit.exe --plain for the six DEVKIT lines above DevKit v1.1.0. Reviewed the six-line diff and both consumers. No changelog entry for a lettering correction with unchanged commands and behavior.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced the terminal logo lettering with DEVKIT using the original six-row block and double-line shadow style. Preserved the color and layout code.
<!-- SECTION:FINAL_SUMMARY:END -->
