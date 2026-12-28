---
id: BACK-1176
title: Review architecture similarity findings and share equivalent logic
status: Done
assignee:
  - '@codex'
created_date: '2026-12-28T12:11:20Z'
updated_date: '2026-12-28T12:48:43Z'
field_updated_at:
  status: '2026-12-28T12:48:43.754Z'
  content: '2026-12-28T12:48:43.754Z'
labels: []
dependencies: []
ordinal: 714000
workflow_history:
  - at: '2026-12-28T12:11:21Z'
    status: In Progress
  - at: '2026-12-28T12:48:43Z'
    from: In Progress
    status: Done
    checked: {dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Classify all 97 findings, consolidate proven duplicates and preserve distinct domain behavior.
<!-- SECTION:DESCRIPTION:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Baseline 9683968, devkit architecture lint --max-count 500. All 97 groups were marked not identical. Numbers below refer to the original report in order. Each group is identified by its first symbol.

### Shared implementation (30)

Consolidated the repeated operations. Endpoint selection, keyboard shortcuts, ID paths, JSON shapes, error handling and permission checks remain specific to each caller.

9. findRow · 19. flowWrites · 21. corners · 22. taskDiffResponse · 28. printDocumentSearchResults · 29. getCliPriorityValues · 31. runSuperprojectDocumentList · 34. getOptionFlags · 35. publishWatchedDecision · 38. refreshDocumentsFromDisk · 40. buildTaskIdentityIndex · 46. collectSuperprojectDocumentSearch · 51. hasAnyRemote · 52. findSectionEndIndex · 53. insertAfterSection · 54. handleArchiveTask · 60. applyBoardFilterPick · 61. moveTo · 62. pageAmount · 69. handleSearch · 72. handleYank · 73. destroy · 79. handleToggle · 80. moveToWorkspace · 82. restoreDraft · 84. applyLinePrefix · 85. handleClick · 90. handleRestore · 91. handleToggleCriterion · 97. demoteWorkspaceDocument

### Shared steps with distinct policies (8)

Shared paging and project context, repair staging, record actions, archive filters, document write state and accessible toggle attributes. Retained type-specific projections, validation, editor actions and layout.

30. runSuperprojectDraftList · 42. applyDuplicateContentIdRepair · 45. collectSuperprojectDocuments · 67. syncReader · 71. handleEdit · 74. mountDecisionsTab · 81. adoptCurrentFile · 89. SubtaskBar

### Different parsing, validation or representation (19)

Keep the different empty values, separators, casing, record fields, paths, token types and syntax rules.

2. configuredWorkSources · 3. withoutDraftRows · 5. splitSpecTokens · 7. listWindowFooter · 8. formatRelative · 17. tokenKind · 25. insertCalloutSpec · 26. insertTableSpec · 27. wrapInline · 32. buildPriorityPromptValues · 33. promptText · 41. normalizePriority · 43. canonicalStatusFilter · 44. documentMatchesFilter · 49. readString · 66. parseCloseTag · 68. decisionMatchesSearch · 77. normalizeProjectDevKitDirectory · 78. getPriorityOptions

### Different algorithms or geometry (11)

Distinct group keys, coordinate spaces, axis or endpoint direction, rounding and fallback rules.

1. connectedGroups · 10. groundOf · 11. fromCorner · 12. nameWidth · 13. centredRect · 14. unionRects · 15. horizontalPaths · 16. compactPath · 18. hidesArrowhead · 63. closestCell · 65. groupById

### Different lifetimes and side effects (24)

Similar setup or control flow, but different resources, transactions, return types, subscriptions, confirmations or recovery paths.

4. withGitRevision · 6. gitInitialized · 20. changePluginSettings · 23. eventsResponse · 24. createDecorationPlugin · 36. replaceVisibleTasks · 37. handleDocumentWrite · 39. refreshTasks · 47. resolveSuperprojectDocumentForView · 48. finishDecisionPromotion · 50. toCreateLockError · 55. handleGetConfig · 56. handleGetDoc · 57. handleCreateDecision · 58. openYankMenu · 59. setFooterContent · 64. runSuperprojectOverviewTui · 70. handleCreate · 75. handleCreateDraft · 76. archive · 88. setWindowDays · 92. addEntry · 95. archive · 96. updateDoc

### Different presentation and navigation (5)

SVG shapes and stroke widths, fields, anchors and router links have separate rendering and navigation contracts.

83. GlobeIcon · 86. SettingValue · 87. Architecture · 93. ButtonLink · 94. MoreHorizontalIcon

Final scan: 68 non-identical candidates. 64 groups have the same members. Workspace search, record editing and document moves regrouped. The new Git pair reads different data (last commit subject vs remote names) and handles failures differently. No scanner settings or exclusions changed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Reduced similarity findings from 97 to 68. Build, binary smoke, typecheck, code lint, DOM (326) and ContentStore (73) passed. Added relationship precedence and multiline Markdown regression cases. Full Windows run initially had 17 failures. Thirteen passed individually with Git Bash, terminal colors, isolated filesystem tests or a diagnostic 30s limit for two slow CLI cases. Four symlink fixtures failed with EPERM on both baseline and current Windows. No CI test limits changed.
<!-- SECTION:FINAL_SUMMARY:END -->
