---
type: C4 Component
title: Terminal widgets
status: stable
tags:
  - tui
groma:
  id: terminal-widgets
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/milestones/tui/milestone-title.ts
    - scanner: typescript
      file: src/features/records/tui/record-actions.ts
    - scanner: typescript
      file: src/features/records/tui/record-panes.ts
      symbol: createRecordPanes
    - scanner: typescript
      file: src/features/tasks/tui/acceptance-criteria-progress.ts
    - scanner: typescript
      file: src/features/tasks/tui/checklist.ts
    - scanner: typescript
      file: src/features/tasks/tui/completion-prompt.ts
      symbol: saveWithCompletionPrompt
    - scanner: typescript
      file: src/features/tasks/tui/filter-header.ts
    - scanner: typescript
      file: src/features/tasks/tui/filter-popup.ts
    - scanner: typescript
      file: src/features/tasks/tui/priority-marker.ts
      symbol: formatPriorityMarker
    - scanner: typescript
      file: src/features/tasks/tui/task-lifecycle.ts
    - scanner: typescript
      file: src/features/tasks/tui/task-row.ts
    - scanner: typescript
      file: src/features/tasks/tui/task-type.ts
      symbol: formatTaskTypeBadge
    - scanner: typescript
      file: src/features/tasks/tui/task-yank-popup.ts
      symbol: openTaskYankPopup
    - scanner: typescript
      file: src/infrastructure/system/clipboard.ts
      symbol: copyToClipboard
    - scanner: typescript
      file: src/shared/tui/code-path.ts
    - scanner: typescript
      file: src/shared/tui/components/action-bar.ts
    - scanner: typescript
      file: src/shared/tui/components/confirm-popup.ts
      symbol: openConfirmPopup
    - scanner: typescript
      file: src/shared/tui/components/generic-list.ts
    - scanner: typescript
      file: src/shared/tui/components/help-popup.ts
    - scanner: typescript
      file: src/shared/tui/components/live-rows.ts
    - scanner: typescript
      file: src/shared/tui/components/text-popup.ts
      symbol: openTextPopup
    - scanner: typescript
      file: src/shared/tui/components/text-prompt-popup.ts
    - scanner: typescript
      file: src/shared/tui/footer-content.ts
    - scanner: typescript
      file: src/shared/tui/heading.ts
      symbol: formatHeading
    - scanner: typescript
      file: src/shared/tui/loading.ts
    - scanner: typescript
      file: src/shared/tui/status-icon.ts
    - scanner: typescript
      file: src/shared/tui/theme.ts
    - scanner: typescript
      file: src/shared/tui/utils/strip-tags.ts
      symbol: stripBlessedFgTags
    - scanner: typescript
      file: src/shared/tui/tui.ts
  technology: neo-neo-bblessed
  color: yellow
  icon: blocks
description: Shared screens, lists, popups and formatting for the terminal UI
---

Building blocks the terminal views share: screen setup and input handling, the color theme, scrollable lists, action bars, filter, text and confirmation popups, the help popup, loading screens, headings and footers, task rows, status and priority icons, checklist and code-path styling, acceptance-criteria progress, clipboard copy and the complete-task action. Some of this formatting also appears in plain text output.

Docs, Decisions and Drafts share the list and reader layout, keyboard scrolling and pane cleanup. The tabs also share search, archive filters and ID copying. Docs and Decisions use the same record lifecycle actions.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | [src/features/tasks/tui/question-decision.ts](../../../../../../../../src/features/tasks/tui/question-decision.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
| [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | [src/shared/tui/components/splash-popup.ts](../../../../../../../../src/shared/tui/components/splash-popup.ts) | Invokes supplied callback: onDismiss | typescript |
| [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | [src/features/tasks/tui/task-architecture.ts](../../../../../../../../src/features/tasks/tui/task-architecture.ts) | Invokes supplied callback: onDismiss | typescript |
| [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | [src/features/tasks/tui/task-comment.ts](../../../../../../../../src/features/tasks/tui/task-comment.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
| [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | Invokes supplied callback: onDismiss | typescript |
| [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | [src/features/tasks/tui/task-flow.ts](../../../../../../../../src/features/tasks/tui/task-flow.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
| [src/features/tasks/tui/filter-popup.ts](../../../../../../../../src/features/tasks/tui/filter-popup.ts) | [src/features/tasks/tui/task-questions.ts](../../../../../../../../src/features/tasks/tui/task-questions.ts) | Invokes supplied callbacks: onDismiss, onHelpClick | typescript |
