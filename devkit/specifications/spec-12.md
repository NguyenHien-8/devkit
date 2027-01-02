---
claims:
  - basis: 595f6a72cf4e
    evidence: DEV-78 Windows x64 Bun Node Go measured and compiled smoke passed. Offline matrix for every native plan. Other toolchain executions and platforms NOT_RUN as documented.
    at: '2027-01-02T05:49:26.177Z'
id: spec-12
creation_key: e551d7e9-6774-46aa-aa7d-f626c5e4fd08
title: Native multi-language coverage toolchains
archived: false
parent: .::m-3#47caa974-7605-4100-b0d1-058d628235bc
requirements: >-
  Four waves from Bun, Node and Vitest through systems, managed and additional
  languages. Retain native diagnostics and use existing readers and gates.
constraints: >-
  No implicit installs or project execution during planning. Keep processing
  independent of toolchains.
failures: >-
  Reject missing tools, invalid outputs, stale inputs and incomplete tests
  without dropping independent jobs.
acceptance: >-
  Package-aware profiles expose selection, version and execution evidence.
  Record real platform results separately from fixture contracts.
references: []
---
Discover and run compatible native measurements with owner-scoped evidence.
