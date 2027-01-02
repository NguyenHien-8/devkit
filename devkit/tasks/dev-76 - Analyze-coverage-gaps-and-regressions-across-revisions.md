---
id: DEV-76
title: Analyze coverage gaps and regressions across revisions
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T03:24:00Z'
updated_date: '2027-01-02T03:49:00Z'
field_updated_at:
  content: '2027-01-02T03:49:00.360Z'
  status: '2027-01-02T03:49:00.359Z'
labels: []
milestone: m-3
devkit_specification: .::spec-10#79e85e84-8191-4dcb-8f63-8c0f99ff37c3
dependencies: []
ordinal: 778000
workflow_history:
  - at: '2027-01-02T03:24:03Z'
    status: In Progress
  - at: '2027-01-02T03:49:00Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement Plan 5 using existing native measurements and immutable observations.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Produce weighted metric groups and evidence-linked findings with explicit measurement limitations.
- [x] #2 Resolve bounded Git changes, renames, removed units, ancestry and compatible baselines.
- [x] #3 Provide read-only CLI analytics, comparison, patch, gaps and bounded trends.
- [x] #4 Verify regression fixtures, measure workloads, update docs and independently review.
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
Trace canonical units and snapshots. Build shared patch correspondence and analytics. Integrate historical queries and CLI. Validate controlled regressions and real campaign, measure, document and deliver.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented canonical analytics, Git correspondence and historical CLI. Native, patch and execution fixtures passed. Seven-format CLI exceeded 10s after four added starts. Move repeated metric comparisons into domain tests. Independent review identified Git overrides, incomplete confidence, aliases, checksum and history budget edge cases. Add regression coverage before gates.

Review fixes now enforce checkout and object ownership, preflight bytes, candidate paths, trust, checksums and shifted private LCOV identities. The broad Git config count guard also rejected harmless credential setup in the host. Replaced with direct override detection and worktree validation. Targeted cases PASS without timeout changes. Windows dogfood using isolated native quality-reports.test.ts matched 711 of 1486 lines (11 tests, snapshot 60b05ae2dbef22007f6d1af7b82f13d156f92409c931fcc151b08832644b5225, verified execution only, dirty tree). Initial timings in ms: analysis 48, DEV-67 to DEV-75 Git diff 213 (158 files, 639 hunks), isolated 10000 lines per snapshot with 2000 changes 309, 8 adjacent comparisons 1718. Native CI coverage, profile and type ownership checks passed 8/8.

Windows x64, 06bdbb3a + scoped diff. PASS focused Bun tests with platform isolation and unchanged 10s deadline (quality-coverage, quality-reports, coverage-history, quality-providers, cli-quality). First combined run 90 passed, 1 POSIX skip, 1 timeout at 10.10s in policy reuse. Isolated source case passed in 9.57s. All 3 impacted CLI scenarios passed on CI bundle, policy reuse 6.67s. Development finding: multiple cold CLI launches leave little margin on Windows. Prefer existing CI bundle and direct domain assertions for repeated metric checks. No timeout adjustment. Independent review and manual review resolved checkout, checksum, budget, trust, move and private identity findings. Verified hidden loss from 3/10 to 8/11 with 1 loss, 6 recoveries and patch 1/3. PASS managed check:types, Biome and build, Bun lint (775), compiled 1.1.0 help, analyze, gaps and smoke-compiled-build with Architecture export. Same live session and checkout, unchanged tools, dependencies, scripts, relevant ignored inputs and artifact SHA256 74873d0df2e00880f76b283dd07fe071b923e0436cc1f723013a953736f17345. Task-only bookkeeping changes are outside check inputs. No portability implied. Documentation, map and changelog updated. Other OS and remote CI NOT_RUN. Old summary-only metrics cannot prove line attribution.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added read-only, owner-scoped analysis, comparison, patch, gaps and trends for four native metrics and five aggregation levels. Historical results preserve provenance and explain uncertainty without relaxing current policy or changing publishing.
<!-- SECTION:FINAL_SUMMARY:END -->
