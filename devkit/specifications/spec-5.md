---
claims:
  - basis: 292872b26216
    evidence: DEV-66 records Windows verification and independent review. Four-module Git fixture passed, rejected tampering and stale attempts. Coverage gates, linked Tasks, Specification, Continuity, executable and mixed-source CLI checks passed. See Task notes for scoped reruns, unsupported sources and untested platforms.
    at: '2027-01-01T18:52:07.890Z'
  - basis: a8ba8e05f7ac
    evidence: Description now summarizes the same acceptance criteria. Reviewed DEV-66 coverage campaign, isolation, evidence, Windows CLI, integrity and publication fixtures. Results and limitations unchanged.
    at: '2027-01-01T18:52:59.102Z'
id: spec-5
creation_key: d528501e-b7a7-4de3-b5d0-9ff2a95f475b
title: Coverage integrity and multi-source reporting
archived: false
parent: .::m-3#47caa974-7605-4100-b0d1-058d628235bc
requirements: >-
  Validate scoped native coverage, account for missing measurements and compare
  compatible evidence. Publish only verified artifacts.
scope: Code Quality, consumers and existing CI collectors
constraints: >-
  Keep independent gates, offline operation and one native execution per
  selection.
acceptance: >-
  Compatible executable units count once. Uncertain scope cannot satisfy
  mandatory gates. Each module has auditable provenance and gaps.
references: []
---
Combine native reports by executable identity and show measurement gaps before publication.
