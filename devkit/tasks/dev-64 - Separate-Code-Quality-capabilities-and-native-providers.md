---
id: DEV-64
title: Separate Code Quality capabilities and native providers
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T16:09:54Z'
updated_date: '2027-01-01T16:34:19Z'
field_updated_at:
  content: '2027-01-01T16:34:19.207Z'
  status: '2027-01-01T16:34:19.207Z'
labels: []
milestone: m-1
devkit_specification: .::spec-3#85b7e2c9-15d8-4035-862e-c2fbdc33d53a
dependencies: []
ordinal: 766000
workflow_history:
  - at: '2027-01-01T16:09:55Z'
    status: In Progress
  - at: '2027-01-01T16:32:02Z'
    checked: {ac: [1, 2]}
  - at: '2027-01-01T16:34:19Z'
    from: In Progress
    status: Done
    checked: {ac: [3, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Decouple shared quality execution from repository and tool choices while preserving native reports and verification guarantees.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Passive selection and project discovery work across isolated package roots and a non-Bun provider.
- [x] #2 Migrate all three checks with compatible flags, profiles, reports, limits, coverage and CI discovery.
- [x] #3 Continuity and evidence consumers share scoped provenance and reject drift, invalid reports and unauthorized execution.
- [x] #4 Dogfood on DevKit, update guidance and map, pass L3 checks, compiled smoke and independent review.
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
Capture baseline costs and behavior. Separate repository policy and provider contracts. Migrate checks and evidence consumers. Exercise isolation, parity and failure paths before delivery.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Baseline 654e50a on Windows Bun 1.5.0. Native and normalized unit report totals agreed at 11 passes. Owner 15 ms, tool 5 ms, revision 204 ms, inventory 73 ms, fingerprint 208 ms and validation 20 ms in one sample. Product finding: fixed module paths leaked into ordinary projects. Separated policy, native discovery and shared execution. Incremental types and passive plan passed.

Initial Windows regression 87 pass, 1 skip. A new bad profile executed a test despite a foreign executable. Enforced project-local references before dispatch and confirmed rejection. Independent review found nested-owner gaps, capability overclaiming, build resolution race, unverified JUnit paths and package policy mismatch. Fixed shared ownership checks, capability filtering, single-plan fingerprinting, physical validation and package-relative reports. Six focused checks passed. Updated Unreleased, guides and Core map.

Windows on 654e50a plus DEV-64. PASS bun run check, check:types, test:tooling (26), final Node profile/export subset (5). Direct Biome 2.6.11 and quality biome matched 239 diagnostics, zero errors/warnings across 1652 files. quality types matched direct exit and zero errors. Direct and normalized unit report suite 11 passes with byte-identical LCOV (3956 bytes). Old and new inventory agreed on all 1350 candidates and ownership. Final sample discovery 196 ms, inputs 759 ms, collect 22 ms under concurrent suite load. Verified local reports only, dirty checkout, installed dependencies, ignored paths and type script preclude portable reuse. No coverage target or speed claim. Checked changed links and native Core map.

PASS Windows platform profile 802 passed, 35 conditional skips, zero failures. After final parser isolation and service guards, rebuilt the JS CLI bundle and retested all four affected suites (quality providers, CLI, reports and Continuity) with isolation and 10s test limits, 97 passed, one conditional skip. Includes native Git provider without Node files, cancellation, stale evidence and fresh-process recovery. Final L3 review checked corrected paths and independent findings. Manual diff review used because codehygiene and cccc unavailable. PASS managed build and SHA-256 match, compiled inspect, plan, shipped guide, single-pass test coverage and standard smoke including Architecture export. Report quality:v1:8cefaa2590f5ab2d6d05ea0ee3584ccb803ae38b73fed693a9fc9974b2427c75. Same-session build review only, no dependency installation or configuration changes after build. NOT_RUN Linux full, macOS, hosted CI, Codecov and release. No further blockers.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Separated passive selection, native providers and shared supervision. Preserved named commands, coverage, CI profiles and Continuity through scoped application services. Only built-in checks are executable in the product.
<!-- SECTION:FINAL_SUMMARY:END -->
