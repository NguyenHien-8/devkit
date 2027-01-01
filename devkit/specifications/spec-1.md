---
claims:
  - basis: 3bd897de2e17
    evidence: DEV-61 local review on Windows x64. All 14 planning integration tests passed in the platform profile, including concurrent edits, dependency reopening, stale claims, owner isolation, independent tasks and MCP denial. Compiled CLI, scoped MCP and export smoke checks passed. See DEV-61 for local limits. No release qualification.
    at: '2027-01-01T14:27:51.172Z'
id: spec-1
creation_key: b0a30d7d-b019-4e4a-a6c3-a3f793528b9c
title: Trace shared planning requirements through execution
archived: false
requirements: >-
  Keep ownership and stable record links through edits. Derive progress from
  tasks and assess reviewed evidence independently of completion.
scope: DEV-61, local and external owners, CLI, scoped MCP and existing consumers
exclusions: Release commitments, new dashboards and workflow engines
constraints: Preserve standalone records, current formats and permissions
behavior: >-
  Show incomplete work, blockers and stale claims without altering completed
  Tasks
failures: >-
  Refuse stale revisions, unsafe paths, missing parents and conflicting
  assignments
acceptance: >-
  An isolated hierarchy survives edits, detects changed evidence and rejects
  ungranted writes while standalone records still work.
references: []
---
Let people and authorized agents maintain goals and requirements offline and review their impact on current work.
