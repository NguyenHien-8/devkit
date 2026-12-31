---
id: DEV-36
title: Harden MCP request lifetimes and scoped workspace mutations
status: Done
assignee:
  - '@codex'
created_date: '2026-12-31T13:15:18Z'
updated_date: '2026-12-31T13:57:33Z'
field_updated_at:
  status: '2026-12-31T13:57:33.083Z'
  assignee: '2026-12-31T13:15:24.302Z'
  content: '2026-12-31T13:57:33.083Z'
labels: []
dependencies: []
ordinal: 738000
workflow_history:
  - at: '2026-12-31T13:15:21Z'
    status: To Do
  - at: '2026-12-31T13:15:24Z'
    from: To Do
    status: In Progress
  - at: '2026-12-31T13:57:33Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow up DEV-32 on cancellation, live launch grants and existing-workspace Dashboard concurrency. Preserve MCP 2026-07-28 and storage contracts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Keep IDs and admission slots through handler completion across SDK cancellation, errors and shutdown
- [x] #2 Require explicit revisions on existing Dashboard mutations and revalidate identity and access under ordered locks
- [x] #3 Exclude invalid grants from metadata, hierarchy, resources and capabilities consistently
- [x] #4 Exercise L3 regressions, independent review, compiled smoke and scoped delivery checks
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task
- [x] #3 Assess the changelog and inspect the scoped diff
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Trace official SDK completion and registry lock ordering, reproduce each invariant in isolated tests, correct owning boundaries, review and qualify affected native profiles and compiled MCP before delivery.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows x64, Bun 1.5.0, working diff at 328a05b2cb6bd609674c8ecc539c828d14216b91. Reproduced 66 starts behind 64 cancelled requests, stale child metadata, missing revision accepted and stale detach during a competing edit. Independent review identified same-name data-directory swaps, checkout replacement during registration and aggregate reads rejecting ahead of siblings. Reproduced all three before corrections. The two isolated integration files then passed 38 tests with 401 assertions. An initial compiled probe expected -32002, but the SDK encodes -32602 on MCP 2026-07-28. Used ResourceNotFoundError and checked the URI as well. Final executable smoke passed on two temporary Git checkouts, nested scopes, discovery, exact reads, create/manage, stale and cross-grant refusals, resource and tool invalidation, checkout isolation and EOF.

L3 on Windows x64. PASS bun run check (698 files, informational diagnostics), bun run check:types (Core, Engine and module boundaries), bun run build, compiled MCP smoke and bun test --isolate for eight workspace, API, export and MCP suites (155 passed). An older test bundle failed the new URI assertion. The rebuilt CLI passed. Earlier platform runs saw intermittent EPERM renames and one linked document watcher timeout. Both affected file selections passed in isolation. The process holding the files was not identified. PASS bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 --reporter=junit with dedicated TEMP and TMP and the final bundle (41 files, 702 passed, 34 skipped, zero failures). NOT_RUN Linux, macOS and full profile. Reviewed scoped diff manually, cccc and codehygiene unavailable. Updated Unreleased and checked documentation links and generated instructions.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Kept MCP request IDs reserved through actual handler settlement and rejected invalidated grants consistently across tools, resources and hierarchy. Required current Dashboard revisions and rechecked authorization and physical identities inside ordered workspace locks. Added concurrency, denial, persistence and shutdown regressions.
<!-- SECTION:FINAL_SUMMARY:END -->
