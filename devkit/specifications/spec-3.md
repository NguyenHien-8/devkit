---
claims:
  - basis: 2e9b557789ac
    evidence: DEV-64 on 654e50a plus scoped diff, Windows Bun 1.5.0. Provider isolation, independent review, lint, types, native parity, platform, focused regressions and compiled smoke passed. Compiled report quality:v1:8cefaa2590f5ab2d6d05ea0ee3584ccb803ae38b73fed693a9fc9974b2427c75 for tests/unit/quality-reports.test.ts with coverage. Same-session evidence only. No hosted or release qualification.
    at: '2027-01-01T16:35:14.261Z'
id: spec-3
creation_key: 85b7e2c9-15d8-4035-862e-c2fbdc33d53a
title: Run provider-based checks without inheriting DevKit conventions
archived: false
parent: .::m-1#6f1b5920-960f-476c-9158-90f3adbbffe0
requirements: >-
  Resolve capabilities deterministically, authorize native tools centrally,
  retain reports and validate evidence through one application interface.
scope: Code Quality, Continuity integration, development coverage, CLI and guidance
constraints: >-
  Preserve public commands, isolation, independent CI and native configuration.
  No runtime plugins, hosted service or new language suite.
failures: >-
  Reject ambiguity, escaped roots, stale inputs and malformed reports. Bound and
  cancel processes.
acceptance: >-
  Exercise existing checks, profiles and coverage, prove a non-Bun extension,
  verify checkpoint reuse and compiled CLI, and independently review the
  boundaries.
references: []
---
Make local checks inspectable, project-scoped and reproducible for people and agents.
