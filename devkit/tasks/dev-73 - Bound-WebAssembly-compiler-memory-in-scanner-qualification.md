---
id: DEV-73
title: Bound WebAssembly compiler memory in scanner qualification
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T01:25:19Z'
updated_date: '2027-01-02T01:33:34Z'
field_updated_at:
  content: '2027-01-02T01:33:34.770Z'
  status: '2027-01-02T01:33:34.770Z'
labels: []
dependencies: []
ordinal: 775000
workflow_history:
  - at: '2027-01-02T01:25:22Z'
    status: In Progress
  - at: '2027-01-02T01:33:34Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix CI scanner qualification on main after the TypeScript 7 migration without weakening discovery, assertions or time limits.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Identify first failures and bound compiler resource usage
- [x] #2 Preserve packaged execution and isolated project state during concurrent scans
- [x] #3 Verify affected scanner tests and CI checks locally and record platform limitations
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Confirm the Task goal, acceptance criteria and applicable quality gates
- [x] #2 Record evidence, limitations and required reviews and reconcile any active checkpoint
- [x] #3 Inspect the scoped diff, preserved behavior, documentation and changelog impact
- [x] #4 Assess actionable dogfooding findings and confirm all mandatory completion criteria in docs/development/rules/verification.md
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Trace GitHub job logs, measure repeated package imports, correct fixture lifetime and validate the affected paths.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DevKit Development. CI 53227123332 on 61b35353 failed Linux ARM64 qualification with 114 failures. CI 53224694819 first hit WebAssembly executable memory exhaustion across macOS, Windows and Linux ARM64. Each temporary import path retained an independent bundled compiler. Preload probe observed 4 compilations of the same 53672775 bytes (SHA-256 prefix 7ced7522c4c0) across 4 React cases. Regression failed before the change on distinct scanner instances. A suite-scoped package with afterAll cleanup now compiles once for those cases plus a concurrent two-project test. Preserve independent per-scan reactors. No assertions, time limits or discovery changed.

Local Windows x64 on 61b35353 with Bun 1.5.0. PASS bun test --max-concurrency=1 --timeout=60000 in plugins for the four framework scanners and HTTP suites, JavaScript manifest, Vue lint, Ruby, Ada, C++, MQL5 and execution evidence (22 suites, 173 pass, 849 assertions, 1 existing win32 filename skip, 0 failures). PASS selected parallel worker checks with --parallel=2 --max-concurrency=1 --timeout=20000 (5 tests), no package directories left. PASS Bun lint, managed types and Biome in one live session on the same inputs. CI 53227123332 Windows x64 and macOS ARM64 logs also confirm executable memory exhaustion. Manual review of test-only changes, existing gates and assertions retained. No product changelog entry or standalone rebuild needed. Other hosts and full CI NOT_RUN locally. No further blocking findings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Reused one real packaged scanner per test suite across Angular, JavaScript, React and Vue. Regression coverage checks concurrent project isolation while bounding compiler imports. Kept all test selection, timeouts and production code unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
