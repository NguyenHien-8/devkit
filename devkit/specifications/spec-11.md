---
claims:
  - basis: 9f7762f85944
    evidence: DEV-77 local Windows verification, shared coverage gates and format agreement, 148 focused passes after isolated retry, one platform skip, 21 CI contracts, rendered HTML and Markdown, managed types, lint, build and compiled smoke. Hosted publication not exercised.
    at: '2027-01-02T04:37:31.956Z'
id: spec-11
creation_key: 1ef4c4a5-d7b3-4d69-aeb7-be9206367ff5
title: Native coverage gates and reports
archived: false
parent: .::m-3#47caa974-7605-4100-b0d1-058d628235bc
requirements: >-
  Use the same effective policies, verified measurements and comparison on CLI
  and CI.
constraints: >-
  Preserve existing gates and optional Codecov, isolate owner evidence and
  untrusted PR data.
failures: >-
  Missing evidence cannot satisfy a mandatory gate. Retain diagnostic results
  safely.
acceptance: >-
  Equivalent inputs agree across formats. Stale and corrupted artifacts fail
  closed.
references: []
---
Make coverage verdicts explainable locally and on CI.
