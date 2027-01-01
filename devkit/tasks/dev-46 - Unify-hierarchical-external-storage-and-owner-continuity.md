---
id: DEV-46
title: Unify hierarchical external storage and owner continuity
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T02:08:52Z'
updated_date: '2027-01-01T02:36:24Z'
field_updated_at:
  content: '2027-01-01T02:36:24.559Z'
  status: '2027-01-01T02:36:24.559Z'
labels: []
dependencies: []
ordinal: 748000
workflow_history:
  - at: '2027-01-01T02:08:55Z'
    status: In Progress
  - at: '2027-01-01T02:32:07Z'
    checked: {ac: [1, 3]}
  - at: '2027-01-01T02:36:24Z'
    from: In Progress
    status: Done
    checked: {ac: [2, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use Registry ownership for hierarchical storage, owner lifecycle, explicit verified migration and Task Continuity across consumers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Resolve hierarchical paths and preserve identity, isolation and detached ownership.
- [x] #2 Protect membership changes and provide explicit recoverable storage and checkpoint migration.
- [x] #3 Bind continuity to owners, verify stale context and retain local behavior.
- [x] #4 Verify affected consumers, Windows profile, independent review and compiled CLI.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
- [x] #4 Assess dogfooding findings under docs/development/rules/verification.md#dogfooding-and-continuous-improvement
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Centralize Registry paths and version validation. Guard membership publication and migration with ordered locks and rollback. Bind and migrate checkpoints, test owners and consumers and verify Windows delivery.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Registry v2 and owner-bound checkpoints implemented. Focused Windows run 43 pass, 1 EPERM during pending group config rename. Investigate atomic publication and verify recovery and migration before qualification.

L3 Windows platform at 9a6e767 plus DEV-46 intermediate bundle 78cd7cb8: bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 --reporter=junit, 743 PASS 34 SKIP 0 FAIL. Independent review identified digest recovery, legacy detached pins, reserved key/path, Windows aliases, config isolation and interrupted journal links. Corrected these and reused atomic Windows record replacement after pending config EPERM. Four focused cases PASS including simulated corruption, alias denial, detach/restore and MCP grant projection. Registry path lookup, Task ID reuse of native validation and Engine aggregate handling receive final affected runs separately.

Final Windows x64 Bun 1.5.0 checks at 9a6e767 plus DEV-46. PASS final CLI bundle 933733be, bun test --isolate affected groups: 171/171 across external-storage, project-core, cli-continuity, server-workspace, server-workspace-records, workspace-list and workspace-records. Includes concurrent upgrade, rollback after interrupted migration, hidden record folders, detached key and generation, Task collisions, stale grants, Dashboard, terminal models and MCP. PASS serial Browser workspace DOM 9/9 and Engine external-history, web-revisions and web-workspace 13/13. Reused earlier unaffected platform results only. PASS bun run check (707 files, 201 informational diagnostics), bun run check:types (8334 files, Engine tsc and module checks), bun run build and compiled 1.1.0 smoke for flat preview, apply, nested owners, four continuity roots, migration, immutable history, drift and untouched checkout. Changed guide references and Unreleased reviewed. Independent review findings addressed, manual branch and failure review because cccc and codehygiene unavailable. NOT_RUN other OS, real user migration, interactive PTY, unrelated full suites.

Dogfooding, both Product and Development. Windows pending config replacement bypassed the DEV-45 guarded path. Reused it for storage metadata, verified affected regressions without extending timeouts. No evidence identifying the specific historical handle in this run. A conflicting or damaged transaction remains blocked for inspection. Restore a detached owner before checkpoint migration and keep original private folders until verified.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Resolve stable owner keys through the registry, move complete subtrees under ordered locks and support explicit versioned layout upgrade and recovery. Keep private immutable checkpoints with their owner and require reconciliation after ownership drift. Protect nested scopes from crossing record or architecture source boundaries.
<!-- SECTION:FINAL_SUMMARY:END -->
