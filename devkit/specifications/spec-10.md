---
claims:
  - basis: 22bae77761a4
    evidence: DEV-76 Windows regression and compiled checks passed. Aggregate rose from 3/10 to 8/11 while a single matched line lost coverage. Changed units 1/3, removed 2. Shifted private identities, instrumentation mismatch, unavailable history, scope and corrupted evidence covered. See Task for timings and limits.
    at: '2027-01-02T03:50:01.428Z'
id: spec-10
creation_key: 79e85e84-8191-4dcb-8f63-8c0f99ff37c3
title: Coverage analytics and regression attribution
archived: false
parent: .::m-3#47caa974-7605-4100-b0d1-058d628235bc
requirements: >-
  Weight compatible measurements, attribute Git patch changes, compare stable
  units and expose uncertainty and actionable gaps through bounded CLI queries.
constraints: >-
  Read only. Preserve native measurements, publishing, gate semantics and
  evidence isolation.
failures: >-
  Incompatible measurements, missing revisions and ambiguous mappings cannot
  imply successful coverage.
acceptance: >-
  Reproduce a loss hidden by a higher aggregate, separate scope drift, and
  identify changed uncovered units with provenance.
references: []
---
Compare verified owner snapshots offline and explain where to test.
