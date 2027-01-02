---
id: DEV-74
title: Persist and protect owner-scoped coverage snapshots
status: Done
assignee:
  - '@codex'
created_date: '2027-01-02T02:15:52Z'
updated_date: '2027-01-02T02:44:43Z'
field_updated_at:
  content: '2027-01-02T02:44:43.986Z'
  status: '2027-01-02T02:44:43.986Z'
labels: []
milestone: m-3
devkit_specification: .::spec-9#b72ef421-5776-4e94-8cbc-b4ef40a4c9b1
dependencies: []
ordinal: 776000
workflow_history:
  - at: '2027-01-02T02:15:54Z'
    status: In Progress
  - at: '2027-01-02T02:44:43Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement coverage plan 4 for native and imported campaigns.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Persist deduplicated versioned snapshots under authorized owners and retrieve without a checkout replay
- [x] #2 Link compact evidence without promoting history and provide bounded CLI access
- [x] #3 Verify recovery, concurrency, retention and protected references
- [x] #4 Dogfood, measure, document, independently review and pass affected checks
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
Resolve private storage and publication invariants. Integrate collection, imports and profile evidence. Exercise cleanup, integrity and isolation. Verify CLI, document and review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Integrated owner snapshots, CLI, profile evidence and retention. Initial integration checks passed. Independent review identified a pending hardlink recovery gap and late policy capture. Added recovery and execution-time fingerprinting for regression validation.

Windows on 7747d687. Dogfooding found valid Bun LCOV was omitted due to backslashes and tracked preload helpers outside production counts. Reused the path resolver and Git inventory without changing measurement or denominator. An isolated 11-test DevKit campaign retained exact 14238-byte LCOV. Publishing twice shared 906042 bytes, charged 907870 including manifests. Publication 87.2/50.7 ms, verified inspect 11.7 ms, reference lookup 7.3 ms, rebuilt corrupt index 27.6 ms. Cleanup with one pin reclaimed only 914 bytes. Added early capture before temp cleanup. Three 10s timeouts in mixed focused run passed in isolation with Core CI preload settings and original deadline. An in-flight run saw the new damaged-baseline assertion fail. Fresh process with validation at baseline selection passed all four affected profile and CLI scenarios. No assertions weakened.

PASS Windows x64 L3 at 7747d687 with scoped edits. Bun focused isolated suites quality-reports, quality-coverage, cli-quality, quality-providers, coverage-history, external-storage and cli-continuity. Affected rechecks used CI Core preload, isolation and 10000ms timeout. Damaged baseline, package, profile and native persistence passed 4/4 in fresh process. Node 26.15.1 test-profiles, coverage and type-coverage 8/8. PASS live Continuity types (check:types), Biome, Bun lint (771 files), Windows build and smoke-compiled-build 1.1.0. Compiled help, verify, inspect and raw export matched the original SHA-256. Reviewed diff, independent storage review addressed, updated Core map, CLI guide, QUALITY and Unreleased. cccc and codehygiene unavailable, manual branch and hygiene inspection. NOT_RUN other OS, POSIX-only case and unaffected suites. Managed observations remain protected, opaque native formats retain normalized data and digests only. Local evidence applies to these inputs in this live session only.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented private owner-scoped coverage history with immutable manifests, verified deduplication, evidence links, bounded inspection, export, index recovery and explicit safe cleanup. Dogfooding verified stable native bytes across processes and a damaged baseline cannot satisfy a comparison.
<!-- SECTION:FINAL_SUMMARY:END -->
