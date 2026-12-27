---
id: BACK-1165
title: Restore DevKit CI and release standalone binaries on GitHub
status: Done
assignee:
  - '@codex'
created_date: '2026-12-27T14:00:16Z'
updated_date: '2026-12-27T14:06:38Z'
field_updated_at:
  status: '2026-12-27T14:06:38.386Z'
  content: '2026-12-27T14:06:38.386Z'
labels: []
dependencies: []
type: bug
ordinal: 703000
workflow_history:
  - at: '2026-12-27T14:00:19Z'
    status: In Progress
  - at: '2026-12-27T14:06:38Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The DevKit rename broke init, launcher fixtures, Git trust checks and the Nix dependency lock. The private package needs a standalone release path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Init honors --devkit-dir and rejects invalid paths and reinitialization overrides.
- [x] #2 Launcher tests cover the installed layout and local builds use dist.
- [x] #3 Git URL, workflow trust, formatting and dependency locks match DevKit.
- [x] #4 Release workflow builds standalone GitHub assets without publishing to npm.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce failures, fix CLI and packaging, regenerate bun.nix, validate the workflows and enable Pages for Groma and the DevKit snapshot.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Restored init and the launcher layout, updated Git paths and trust fixtures, regenerated bun.nix with bun2nix 2.1.2 and enabled Pages. Type checks, Biome, targeted tests and the Windows executable smoke test passed. Release now builds six standalone GitHub assets with checksums. Publishing requires Apple signing credentials.
<!-- SECTION:FINAL_SUMMARY:END -->
