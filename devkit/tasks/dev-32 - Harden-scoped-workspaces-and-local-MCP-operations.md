---
id: DEV-32
title: Harden scoped workspaces and local MCP operations
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T11:01:37Z'
updated_date: '2026-12-31T12:09:12Z'
field_updated_at:
  status: '2026-12-31T12:09:12.258Z'
  assignee: '2026-12-31T11:02:34.763Z'
  content: '2026-12-31T12:09:12.258Z'
labels: []
dependencies: []
ordinal: 734000
workflow_history:
  - at: '2026-12-31T11:01:40Z'
    status: To Do
  - at: '2026-12-31T11:02:34Z'
    from: To Do
    status: In Progress
  - at: '2026-12-31T12:09:12Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Unify scope identity and management, protect registry mutations and extend authorized local stdio tools.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Resolve and manage hierarchy and availability consistently across clients with owner isolation.
- [x] #2 Validate storage identity, recovery, discovery and concurrent mutations.
- [x] #3 Support bounded MCP reads and explicitly authorized Task operations with revisions and cancellation.
- [x] #4 Verify affected profiles, builds, smoke tests, guidance and independent review.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Trace registry and grants first. Protect lifecycle and revision checks, then propagate scope metadata and operations to consumers. Extend stdio through native Core methods. Verify L3 denial, race and profile cases, compiled smoke and independent review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows on 6cb38c6 plus changes. Independent review found stale membership, TUI detach/add, stale settings, reserved keys and oversized response risks. Fixed and added regressions. Initial platform bundle was superseded during the run (682 pass, 34 skipped, 2 failures). Fresh source confirmed both fixes. Initial workspace run 148 pass, 10 failures. Exact local tree paths must outrank nested basenames. All 21 milestone cases and completed list passed after correction. Two filter loops still exceeded 10s in isolation due to 18-21 serial CLI invocations. Split by filter preserving all comparisons. Updated user requirement supersedes older MCP compatibility. Use stable 2026-07-28 only, official @modelcontextprotocol/server 2.6.0 (Apache-2.0, bundled on demand, four lock entries) for standard discovery, validation and stdio, reject old handshakes and batches. Verify source and executable.

Windows x64, Bun 1.5.0, base 6cb38c6 with scoped changes. SDK initially accepted a different protocol after a modern opening. Added a per-request guard and verified rejected writes leave no Task. Source stdio 2/2 PASS. Fresh SDK bundle with bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 PASS 683, 34 platform skips. Separate workspace filters PASS all 13 (78 assertions, original timeout). Subsequent Statistics correction after reproducing 1 instead of 0 offline. Focused Statistics/CLI/TUI 43 PASS, Web DOM 42 PASS. bun run check (162 infos), check:types (Core and Engine), test:tooling (18), update-nix:ci (matched bun.nix), build and scripts/build/tests/smoke-compiled-build.ts dist/devkit.exe 1.1.0 PASS. Temporary compiled two-checkout smoke PASS for nested membership, 2026-07-28 discovery, create, manage, exact read, stale and out-of-grant refusals, checkout isolation and EOF. Reviewed scoped diff and changelog, validated 10 local links and protected blocks. NOT_RUN full Linux/macOS, real mobile browsers, Nix build and power loss. Native interactive PTY BLOCKED on Windows. Manual branch and diff checks used where cccc and codehygiene were unavailable.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Unified external hierarchy operations and availability counts, pinned owner checks under lock, and scoped Dashboard actions. Replaced handshake and batch code with the official modern stdio SDK. Exact owner reads and opt-in Task management retain confirmation, grant and revision checks. Updated the platform profile, documentation, Nix inputs and Unreleased.
<!-- SECTION:FINAL_SUMMARY:END -->
