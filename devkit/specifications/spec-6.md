---
claims:
  - basis: 6ec986d4c8b3
    evidence: DEV-67 at 304f05ac plus scoped changes on Windows x64. Verified 20 original failures and 105 passing cases in affected suites. Passed CI campaign fixture, Node tooling, affected scanner, focused profile, independent review, managed build and compiled coverage smoke. Local verification only.
    at: '2027-01-01T19:59:19.348Z'
id: spec-6
creation_key: 93fb1497-1e7d-4707-80cb-867ccabe0565
title: Independent and reliable coverage verification
archived: false
parent: .::m-3#47caa974-7605-4100-b0d1-058d628235bc
requirements: >-
  Preserve native collection, provenance, permissions and evidence. Resolve
  Windows report failures and distinguish artifact errors.
scope: Coverage Core, consumers, CI reporting and verification
acceptance: >-
  Windows regressions have focused coverage. Unverified artifacts cannot pass
  checks. CI retains validated evidence without external publishing.
references: []
---
Keep validated coverage usable locally and in CI without hosted reporting.
