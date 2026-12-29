---
id: BACK-1186
title: Move architecture agent guides into repository documentation
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T06:03:58Z'
updated_date: '2026-12-29T06:08:13Z'
field_updated_at:
  status: '2026-12-29T06:08:13.859Z'
  content: '2026-12-29T06:08:13.859Z'
labels: []
dependencies: []
modified_files:
  - docs/architecture/README.md
  - docs/architecture/agent-instructions/describe.md
  - docs/architecture/agent-instructions/devkit.md
  - docs/architecture/agent-instructions/draft.md
  - docs/architecture/agent-instructions/index.md
  - docs/architecture/agent-instructions/inspect.md
  - docs/architecture/agent-instructions/relationships.md
  - docs/architecture/agent-instructions/structure.md
  - engines/groma/.gitignore
  - engines/groma/scripts/build.ts
  - engines/groma/src/features/agent-instructions/agent-instructions.ts
ordinal: 724000
workflow_history:
  - at: '2026-12-29T06:03:59Z'
    status: In Progress
  - at: '2026-12-29T06:08:13Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Relocate the source guides under docs while preserving engine ownership, executable asset paths and the architecture agent-instructions command.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Retain the complete index and all six specialized guides in one source location.
- [x] #2 Source and built commands preserve output and exit status, with the same executable asset paths.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Capture current command outputs. Move the source guides, update engine lookup and packaging inputs, and compare source, bundled and standalone behavior.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved seven unchanged Markdown guides under docs/architecture/agent-instructions and linked them from the architecture guide. The engine and build share one source location. Verified all seven docs/agent-instructions paths inside the Windows executable. Source, JS bundle and standalone CLI matched the baseline in nine cases including stdout, stderr and exit codes. Engine reads, types, lint, upstream sync and compiled smoke passed. Integration tests passed with one Windows symlink skip.
<!-- SECTION:FINAL_SUMMARY:END -->
