---
claims:
  - basis: 42353b1853cb
    evidence: Reviewed DEV-65 on Windows x64 at 89af2df9 with scoped changes. Platform 812 passed, 35 skipped, tooling 26 passed. Independent review and local gates passed. Compiled CLI merged two requests and reused one observation on fresh execution. Darwin PID state unconfirmed. See DEV-65 for evidence and limitations.
    at: '2027-01-01T17:42:15.208Z'
id: spec-4
creation_key: 2fa616c0-ad98-43c3-aa03-5a7546de6ea3
title: Coordinate local checks and evaluate owner-scoped evidence
archived: false
parent: .::m-2#88c070bf-cd91-46b1-aa99-adca0fb4324c
requirements: >-
  Resolve declarative profiles, control execution and cancellation, evaluate
  measured results, and share private validated evidence through Tasks, planning
  and Continuity.
scope: >-
  Code Quality, planning and Continuity with DevKit profiles and regression
  coverage
constraints: >-
  Preserve native discovery, authorization, independent CI and portability
  restrictions. No new backend, dynamic commands or implicit acceptance.
failures: >-
  Fail closed on missing measurements, ownership loss, stale or corrupt
  evidence. Do not replay valid compatible checks.
acceptance: >-
  Demonstrate passive planning, multiple providers and package roots,
  policy-only reevaluation, Task and Specification checks, lock loss and
  recovery. Review and qualify locally.
references: []
---
Support independent native checks and explicit reviewed evidence across task handoffs.
