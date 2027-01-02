---
claims:
  - basis: 64e52fca8df5
    evidence: DEV-74 verified on Windows. Owner migration, retention, concurrency, recovery, evidence integrity and seven-format regressions passed. Native compiled LCOV matched after session change. Managed checks and CI tooling passed locally. Other platforms not run.
    at: '2027-01-02T02:44:45.382Z'
id: spec-9
creation_key: b72ef421-5776-4e94-8cbc-b4ef40a4c9b1
title: Coverage storage and evidence lifecycle
archived: false
parent: .::m-3#47caa974-7605-4100-b0d1-058d628235bc
requirements: >-
  Keep immutable, versioned observations, verified content-addressed reports and
  measurements, compact evidence links and rebuildable indexes.
constraints: >-
  Private storage only. Preserve existing gates and CI. No hosted services or
  analytics.
failures: >-
  Reject invalid identities, corrupt content, unsafe paths and unresolvable
  budgets. Preview cleanup and protect references.
acceptance: >-
  Historical data remains verifiable across sessions and revisions. Cleanup
  preserves shared and referenced content.
references: []
---
Retrieve owner-isolated coverage observations without rerunning or promoting historical data.
