---
id: DEV-66
title: Validate and report multi-source coverage
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T18:14:51Z'
updated_date: '2027-01-01T18:51:00Z'
field_updated_at:
  content: '2027-01-01T18:51:00.852Z'
  status: '2027-01-01T18:51:00.851Z'
labels: []
milestone: m-3
devkit_specification: .::spec-5#d528501e-b7a7-4de3-b5d0-9ff2a95f475b
dependencies: []
ordinal: 768000
workflow_history:
  - at: '2027-01-01T18:14:52Z'
    status: In Progress
  - at: '2027-01-01T18:45:38Z'
    checked: {ac: [1, 2]}
  - at: '2027-01-01T18:51:00Z'
    from: In Progress
    status: Done
    checked: {ac: [3, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Extend existing coverage under Code Quality to report compatible, auditable measurements across providers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bounded LCOV and XML readers preserve real executable identities, reject invalid inputs and distinguish measurement gaps.
- [x] #2 Compatible reports merge once, revisions and incompatible measurements remain explicit in CLI, policies and evidence.
- [x] #3 Native Core, Architecture, scanner and tooling runs produce verifiable scoped artifacts for optional publishing.
- [x] #4 Document usage, limits, before and after measurements and verification with independent review.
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
Baseline discovery. Harden readers and identity. Integrate campaign aggregation, gates and evidence. Validate native CI exports and optional publication. Review, verify and deliver.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DEV-65 baseline e15792f1, Windows Bun 1.5.0. Git inventory 3519 entries, production 1358. Full discovery 110 architecture, 123 core, 19 DOM, platform 44. Two-file 15-pass baseline Core 417/437 on 7 files, Architecture 3222/6657 on 82, scanner and tooling unmeasured. Node native LCOV confirmed function/branch records outside previous reader. No hosted publication attempted.

DevKit Development and Product. Independent review confirmed fixes for removed-file hunks, ambiguous roots, incomparable inventory, empty scopes, out-of-range locations and actual Node suite verification. Windows platform 818 pass, 35 skip and one mixed-module import failure while I edited inventory during execution. Hold inputs fixed during checks. Affected 4-file verification on stable inputs passed import, cross-revision patch and all but one test (102 pass, 1 skip). Fresh Continuity readers exceeded 10s at 10.35s even isolated. Overlapped the independent read-only processes on the published receipt, preserving all assertions. Rerun passed in 8.62s. Native Node validation exercised successful and tampered CI inputs. No timeout changes.

Independent review PASS after the fixes above. Windows Bun 1.5.0 and Node 26.12.1. Final Node V8 run 27 passed with CI variables, including all four module fixtures and tamper refusals. JS scanner selection 11 passed and 1 platform skip. Full discovery 110 Architecture, 124 Core, 19 DOM, platform 45. Original two-file sample 15 passed again. Core 541/669 on 8 files, Architecture 3222/6657 on 82, plus scanner 1895/3872 on 45 and Node tooling 291/371 on 4. Local sample only, 139 measured including 5 zero-hit, 1114 eligible unmeasured, 115 unsupported, 2162 excluded or unclassified, 0 incompatible. Reads and parsing 664 ms and aggregation 8.6 ms with approx 154 MB RSS delta. Large temporary bundles prompted streaming scanner validation, 163 records in 659 ms with 97 MB RSS delta. Shared Node console reporter avoids the previous listener warning. Windows compiled smoke, help, summary, LCOV export and tamper rejection passed with the schema constant in the fixture. SHA256 1b993787e0c1cdb6f159330d6520723200b1d269213453ccf10489585edf5342 matched the live checkpoint without drift. Native check PASS. Focused quality 3 executed, 0 reused, Biome 1671 files 0 errors and warnings, full check:types and 11 tests 483/597 lines passed. Threshold-only test reused 1 result without execution. Same-session evidence only, installed dependencies, project script and ignored paths limit portability. Bash syntax and 12 links passed. cccc, codehygiene and actionlint unavailable, used manual review, Biome and workflow tests. Full Linux, macOS, 26-scanner Linux qualification and hosted uploads not run.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added bounded native report readers, owner-bound campaign validation, measured and changed-line gates and audited publication. Verified Windows CLI, affected consumers and isolated CI artifact pipeline. Hosted and other platform outcomes remain unobserved.
<!-- SECTION:FINAL_SUMMARY:END -->
