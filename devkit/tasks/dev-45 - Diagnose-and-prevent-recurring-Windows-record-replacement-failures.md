---
id: DEV-45
title: Diagnose and prevent recurring Windows record replacement failures
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T01:11:43Z'
updated_date: '2027-01-01T01:46:35Z'
field_updated_at:
  content: '2027-01-01T01:46:35.474Z'
  status: '2027-01-01T01:46:35.474Z'
labels: []
dependencies: []
type: bug
ordinal: 747000
workflow_history:
  - at: '2027-01-01T01:11:46Z'
    status: In Progress
  - at: '2027-01-01T01:18:55Z'
    checked: {ac: [1]}
  - at: '2027-01-01T01:46:35Z'
    from: In Progress
    status: Done
    checked: {ac: [2, 3], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Trace owners and failed Windows replacements from DEV-36 through DEV-44. Preserve record integrity, assertions and time limits.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Collect live Windows holder and failure evidence and distinguish historical uncertainty.
- [x] #2 Fix confirmed replacement failures without weakening conflict, access, lock or cleanup guarantees.
- [x] #3 Cover the failure and controls on Windows and verify the platform profile and compiled CLI.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Verify acceptance criteria and applicable gates under docs/development/rules/verification.md
- [x] #2 Record evidence, limitations and required review outcomes on the Task and reconcile any active checkpoint
- [x] #3 Assess the changelog and inspect the scoped diff
- [x] #4 Assess dogfooding findings under docs/development/rules/verification.md#dogfooding-and-continuous-improvement
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Measure both names and open handles at failure, validate probes with controlled readers, isolate the first failed check. Prove the fix against unchanged Windows limits, contention and conflict controls, the native profile and executable.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Windows 10.0.26300 x64, Bun 1.5.0 on 25b646c. DEV-36, DEV-41, DEV-43 and DEV-44 had no PID capture. Reproduced a real EPERM in the original worktree-refresh dependency edit with a temporary Bun preload. Three affected files 80 pass, 1 skip, 1 fail (real-suite.log). NtQueryInformationFile class 47 reported only System PID 4 on the destination across 8 rename and 8 FileRenameInfoEx failures. Staging had only the expected Bun native handle. File identities were stable and DELETE opens succeeded. A controlled deny-delete reader instead returned its Bun PID and Win32 sharing violation 32. No evidence implicates a particular driver, antivirus or Git. Basic isolated writes alone did not reproduce it.

DEV-45 root cause in real disposable Task fixtures: PID 4 retained the original file with DELETE sharing while Windows denied removing its last name. Win32 5 and NTSTATUS C0000022 for rename and native link replacement. A same-directory second link to the old bytes allowed 6 of 6 observed denials to publish while PID 4 still held the old file. Rejected delete-pending cleanup after five fixture timeouts. POSIX removal instead cleared 4 of 4 observed aliases immediately. Reproduced with non-executable section on disposable data (2 failures before changes). Review found read-only and late cleanup gaps. Extended tests failed twice before the cleanup correction, then 15 focused Windows tests passed, including all 4 new cases. Recheck ownership on both files and the new link. Only unused retry delays can be spent after publication. No added wait budget. Final gates pending.

DevKit Product and Development. Keep the original delays and separate access denial from sharing denial. Independent review found cleanup could race a replacement and skip read-only files. Reproduced cleanup gaps. Verify against the pre-link identity independently of writability, synchronously recheck all names at publication, preserve a foreign substitution and identify leftover links by basename. Live instrumented intermediate run passed 45 disposable fixtures, including publication while System still held the old file. Updated Unreleased and documented recovery. Manual diff and failure-path review, cccc and codehygiene unavailable.

L3 Windows x64 Bun 1.5.0 at 25b646c plus DEV-45. PASS bun scripts/ci/run-ci-tests.ts --profile=platform --parallel=1 --isolate --timeout=10000 --max-concurrency=1 --reporter=junit with CLI bundle 5bac557c. Single run 42 files, 739 pass, 34 skip, 0 fail. Additional bun test --isolate core-records-lifecycle, workspace-records, server-workspace-records and config-watcher had 55 pass and a prefix-only config EPERM. Only config-watcher passed retry=false. New deterministic no-retry case failed before the correction. Pass an empty wait budget and retain immediate atomic fallback. PASS affected final selection atomic-task-create and config-watcher 46/46 including 5 new Windows cases. Retain remaining unaffected results from this Task because normal calls always supplied the same array, and discovery, configuration and environment did not change. No second full profile. PASS bun run check (705 files, 198 infos), bun run check:types including Engine and modules, final bun --check (8332 files) and bun run build. Compiled devkit.exe 1.1.0 PASS real Windows sharing denial, concurrent reader bytes, update, title change and cleanup. NOT_RUN Linux, macOS, unrelated full suites. Permanent access denial and unsupported hard links still fail safely. PID 4 is observed on this machine, historical PIDs and kernel driver unknown.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Keep the old file reachable through a temporary hard link during Windows last-link denial. Revalidate authorization, file identity and content before publishing atomically. Bound cleanup by unused wait slots and preserve other writers. Five Windows regressions added without relaxing timeouts or existing tests.
<!-- SECTION:FINAL_SUMMARY:END -->
