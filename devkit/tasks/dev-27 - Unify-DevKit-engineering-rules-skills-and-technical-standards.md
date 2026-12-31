---
id: DEV-27
title: Unify DevKit engineering rules, skills and technical standards
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T06:11:00Z'
updated_date: '2026-12-31T06:47:29Z'
field_updated_at:
  content: '2026-12-31T06:47:29.860Z'
  status: '2026-12-31T06:47:29.860Z'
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
  - at: '2026-12-31T06:36:19Z'
    from: Done
    status: In Progress
  - at: '2026-12-31T06:47:26Z'
    checked: {ac: [4, 5]}
  - at: '2026-12-31T06:47:29Z'
    from: In Progress
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Give agents a selective entry point for DevKit engineering. Original scope was documentation only. The authorized follow-up covers client discovery, recovery, quality gates and scanner registry test compatibility. Preserve product behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Route agents to authoritative rules and technical references without conflicting workflow instructions.
- [x] #2 Provide reusable skill instructions for all requested engineering activities.
- [x] #3 Verify paths and commands against source without running application checks or builds.
- [x] #4 Resolve the canonical skills and clarify guidance, recovery, review and delivery.
- [x] #5 Cover TSX with root quality gates and verify scanner registry compatibility in source and executable.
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

Authorized follow-up at 3decd8e. Preserve earlier documentation evidence. Inspect discovery, measure newly covered TSX diagnostics, correct the scanner fixture, verify affected gates and deliver directly on main.

Baseline 3decd8e. Registry install failed with required 1.1.0 vs host 1.0.0. Changing only fixture compatibility to scannerHost fixed all 6 registry tests, including executable and source. Incompatible scanner rejection passed separately. Windows build, compiled smoke, Core and Engine types and plugin types passed. Agent integration 14 passed, 1 Windows skip. Codex skills/list returned 12 enabled repository skills. Claude initialized the project manager, with file-based skill access via CLAUDE.md. Original Biome rules pass 518 files with 89 infos. Extending to 155 untouched TSX files produced 480 errors across 673 files, including hook dependencies and accessibility. No runtime edits made. Repeating lint without changing coverage or fixing those files cannot resolve this.

Approved TSX policy verified. bun run check passed 520 files with 89 infos plus changed TSX. The separate bun run check:tsx report found 480 errors, 239 warnings and 45 infos in 155 unchanged files. lint-staged matched all 647 TS/TSX source and test paths. Eight tooling tests passed including temporary Git cases for committed, staged, untracked and existing files. Final root/engine type checks passed. 127 local links resolved and generated blocks were unchanged. Manual diff review performed. cccc and codehygiene unavailable, no independent review required. No changelog entry for guidance, quality tooling and fixture-only changes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Established selective engineering guidance with six rules, twelve procedures and source-linked technical standards. Task and main delivery policy stays in CONTRIBUTING. Verified documentation scope without executing product checks or changing runtime behavior in the initial phase. Follow-up verified Codex discovery and Claude access, changed-file TSX enforcement, compiled and source registry installation and the unchanged scanner compatibility guard. Existing TSX debt is reported separately.
<!-- SECTION:FINAL_SUMMARY:END -->
