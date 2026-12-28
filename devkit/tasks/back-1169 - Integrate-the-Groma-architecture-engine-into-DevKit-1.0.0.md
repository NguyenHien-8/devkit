---
id: BACK-1169
title: Integrate the Groma architecture engine into DevKit 1.0.0
status: Done
assignee: []
created_date: '2026-12-28T02:24:33Z'
updated_date: '2026-12-28T02:34:08Z'
field_updated_at:
  status: '2026-12-28T02:34:08.610Z'
  content: '2026-12-28T02:34:08.610Z'
labels: []
dependencies: []
ordinal: 707000
workflow_history:
  - at: '2026-12-28T02:24:34Z'
    status: To Do
  - at: '2026-12-28T02:34:08Z'
    from: To Do
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use one DevKit runtime for architecture commands, project maps and Git-backed OKF data.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Serve architecture and linked tasks in process
- [x] #2 Build and exercise architecture commands in the DevKit binary
- [x] #3 Upgrade existing OKF data without changing component identities
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Mounted the Groma OKF engine inside DevKit, shared project task data with the viewer and terminal, and switched architecture publication to the unified CLI. Validated migration idempotence, frozen install, binary and JS bundle, pinned TypeScript scanning, server integration and trust checks on Windows.
<!-- SECTION:FINAL_SUMMARY:END -->
