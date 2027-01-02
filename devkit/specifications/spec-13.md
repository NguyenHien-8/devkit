---
claims:
  - basis: 466536c13712
    evidence: DEV-79 on 720378f Windows x64. Real Bun observations matched across CLI, MCP and API. Verified history integrity, ownership denial, Windows locking, offline Chrome desktop and mobile, type checking, Biome, build and compiled smoke. See DEV-79 for counts and limitations.
    at: '2027-01-02T07:16:44.897Z'
id: spec-13
creation_key: a0c34cb0-90d2-412d-957d-4690ec55e4a0
title: Unified Code Quality dashboard and test analytics
archived: false
parent: .::m-3#47caa974-7605-4100-b0d1-058d628235bc
requirements: >-
  Read-only shared CLI MCP and Browser projections with bounded navigation and
  revision-safe comparisons.
constraints: >-
  Preserve owner grants, provider limitations, existing gates and independent
  Git commits. No tool execution on read.
failures: >-
  Reject missing, stale, incompatible and untrusted data without fabricated
  measurements.
acceptance: >-
  Inspect coverage, tests, changes, gates, tools and configuration across
  contexts and verify native and rendered flows.
references: []
---
Navigate real private quality data offline from summaries to measured source and test cases.
