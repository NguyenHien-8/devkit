---
id: DEV-49
title: Publish checkpoint heads atomically and recover interrupted legacy migrations
status: Done
assignee:
  - '@codex'
created_date: '2027-01-01T03:41:27Z'
updated_date: '2027-01-01T04:07:37Z'
field_updated_at:
  content: '2027-01-01T04:07:37.423Z'
  status: '2027-01-01T04:07:37.422Z'
labels: []
dependencies: []
type: bug
ordinal: 751000
workflow_history:
  - at: '2027-01-01T03:41:30Z'
    status: In Progress
  - at: '2027-01-01T04:07:37Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An interruption after replacing previous but before current can alias both pointers. Preserve legacy reads, explicit recovery and immutable history without accepting unrelated or damaged snapshots.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Publish the checkpoint pair through one atomic commit point for standalone and owner-local stores.
- [x] #2 Recover duplicate legacy pointers from verified history, including roots, without guessing from uncommitted children.
- [x] #3 Preserve migration preview checks, bindings, owner scope and integrity denials for both formats.
- [x] #4 Verify interruption, explicit recovery and migration through tests, review and compiled CLI.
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
Reproduce the interrupted legacy pair and the publication gap. Share pointer resolution between reads and migration, preserve original history, then exercise corruption, stale previews, writers, recovery and both store layouts.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
At fab4e5c the two files match the linked c644c75 sources. DEV-47 requires rejection of previous pointer substitution. Existing migration wraps each pointer separately to preserve legacy owner provenance.

DevKit Product. Windows x64, Bun 1.5.0 at fab4e5c. Three initial regressions failed before the fix. Rewinding the commit point exposed the wrong previous ID, duplicate legacy pointers returned the head as its own backup, and migration rejected the interrupted writer. Publish one checksummed pair after immutable body verification. Resolve only the duplicate legacy case against verified ancestry. Stage scoped successors from the exact source bytes in the migration preview.

Independent integrity review identified stale retained backups, imported owner wrappers, loss of the source parent pin and expired writer locks. Restored the directory check on both collections, verified wrapper transformations, ignored only expired empty task locks, and required unambiguous ancestry for lone backup recovery. A damaged tail reproduced an unsafe recovery before validation moved ahead of Task filtering. Follow-up review passed. Ambiguous or damaged history blocks fallback. A first save or lone backup check can read the full family directory in a flat store.

PASS accumulated Windows evidence for 41 distinct cli-continuity cases. Reconciled case names with the suite. Honored the request to keep successful tests from earlier iterations, including 12 prior cases and 29 passing in the last isolated selection with the fresh CLI bundle. No single full rerun on the final tree. PASS bun run check (707 files, informational findings), JS bundle, bun run build Windows x64, compiled CLI smoke for atomic IDs, duplicate legacy read, upgrade and explicit recovery over damaged current bytes. The initial type check found TS7022 in a test fixture, corrected with an explicit ID type. Updated Task Continuity guide and Unreleased. NOT_RUN other platforms or unrelated suites.

PASS bun run check:types after the type-only correction (8334 files plus engine tsc and module validation). Manual scoped diff, git diff --check and independent integrity review passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Save both checkpoint IDs with one atomic manifest replacement. Read legacy data without rewriting it, resolve interrupted duplicate pointers through verified snapshots and migrate the committed heads while retaining the original bytes. Refuse ambiguous fallback, invalid ancestry, active locks and changed sources.
<!-- SECTION:FINAL_SUMMARY:END -->
