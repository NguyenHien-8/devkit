---
id: BACK-1180
title: Resolve duplicate logic and verify architecture lint precision
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T14:23:03Z'
updated_date: '2026-12-28T14:56:14Z'
field_updated_at:
  status: '2026-12-28T14:56:14.873Z'
  content: '2026-12-28T14:56:14.873Z'
labels: []
dependencies: []
ordinal: 718000
workflow_history:
  - at: '2026-12-28T14:23:07Z'
    status: In Progress
  - at: '2026-12-28T14:56:14Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Classify every reported group, consolidate repeated behavior and verify lint with focused regression cases and the full repository.
<!-- SECTION:DESCRIPTION:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Full Windows scan of the project before and after changes. Numbers below refer to the initial lint order, with the first operation naming each group.

The original rule reported 68 groups (1 exact and 67 similar) across 7,526 bodies. After extraction it still grouped 34 sets of functions across 7,540 bodies, none exact. Isolated tokens such as normalized variable slots, branches and return statements could match despite different calls and operands.

Near matches now also require ordered adjacent token pairs at the same 70% similarity. The exact check, size limits and scan scope are unchanged. Replaying both snapshots with this rule yielded 23 groups before extraction and zero after. Four regression cases check exact copies, a modified copy across partitions, unrelated operations with the same scaffolding, and nesting.

### Consolidated all or part of the behavior (40 groups)

- Shared plugin validation, section removal, list cleanup, Git execution, pagination and relative paths — 2 configuredWorkSources, 3 withoutDraftRows, 5 splitSpecTokens, 6 gitInitialized, 7 listWindowFooter, 8 formatRelative.
- Shared routing axes and endpoint rules, token highlighting, event streams and editor operations — 14 horizontalPaths, 16 tokenKind, 17 hidesArrowhead, 19 eventsResponse, 20 createDecorationPlugin, 22 insertTableSpec.
- Shared record writes, publication, refresh, repair, project lookup, promotion and route reads — 18 changePluginSettings, 28 handleDocumentWrite, 29 refreshTasks, 31 applyDuplicateContentIdRepair, 35 resolveSuperprojectDocumentForView, 36 finishDecisionPromotion, 41 handleGetDoc, 68 updateDoc.
- Shared choice handling, filters and directory validation — 25 buildPriorityPromptValues, 30 normalizePriority, 32 canonicalStatusFilter, 56 normalizeProjectDevKitDirectory, 57 getPriorityOptions.
- Shared footer rendering, navigation, workspace sessions, record panes, actions and cleanup — 44 setFooterContent, 45 closestCell, 46 runSuperprojectOverviewTui, 49 syncReader, 50 decisionMatchesSearch, 51 handleCreate, 52 handleEdit, 53 destroy.
- Shared milestone actions, SVG defaults and glyphs, task entry and link properties — 55 archive, 59 GlobeIcon, 61 Architecture, 64 addEntry, 65 ButtonLink, 66 MoreHorizontalIcon, 67 archive.

### Kept separate after checking the matched operations (28 groups)

- Similar loops group different data or manage different resources, including revision and fixture lifetimes — 1 connectedGroups, 4 withGitRevision, 47 groupById.
- Geometry uses different coordinate spaces, bounds, ordering and path operations. Both name widths already use nameCells — 9 groundOf, 10 fromCorner, 11 nameWidth, 12 centredRect, 13 unionRects, 15 compactPath.
- Callouts, fences, inline whitespace and tag parsing have separate syntax rules — 21 insertCalloutSpec, 23 wrapInline, 48 parseCloseTag.
- Document labels and paths differ from decision statuses. Collection and printing already share their traversal — 24 runSuperprojectDocumentSearch, 33 documentMatchesFilter, 34 collectSuperprojectDocuments.
- Prompt types, state indexes, copy menus and creation flows own different input and selection state — 26 promptText, 27 replaceVisibleTasks, 43 openYankMenu, 54 handleCreateDraft.
- Types, lock scope, Git output, configuration, milestones and uploads use different validation and errors — 37 readString, 38 toCreateLockError, 39 getLastCommitMessage, 40 handleGetConfig, 42 handleCreateDecision.
- Adoption, transfer, display semantics, saved preferences and progress markers have distinct UI effects — 58 adoptCurrentFile, 60 SettingValue, 62 setWindowDays, 63 SubtaskBar.

Compiled scan created no new components after assigning the shared files to Git operations and the Markdown editor. Lint found no drift or duplicate logic. Checked 891 owned source files and 902 links with no missing targets or duplicate owners.

Windows verification passed for type checks, Biome, the compiled build, smoke checks and architecture lint. Scoped tests passed for 224 CLI, storage, server and terminal cases, 326 browser cases and 153 engine cases. Two existing platform-specific engine tests were skipped on Windows. The scan also reported 75 informational React binding limitations on spread props.
<!-- SECTION:NOTES:END -->
