---
type: C4 Component
title: UI controls
status: stable
tags:
  - web
  - controls
groma:
  id: ui-controls
  parent: web-ui
  code:
    - scanner: react
      file: src/app/web/components/NewerVersionNotice.tsx
    - scanner: typescript
      file: src/app/web/components/NewerVersionNotice.tsx
      symbol: NewerVersionNotice
    - scanner: react
      file: src/features/tasks/web/components/LabelFilterDropdown.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/LabelFilterDropdown.tsx
      symbol: LabelFilterDropdown
    - scanner: react
      file: src/shared/web/components/ActionsMenu.tsx
    - scanner: typescript
      file: src/shared/web/components/ActionsMenu.tsx
    - scanner: react
      file: src/shared/web/components/ChipInput.tsx
    - scanner: typescript
      file: src/shared/web/components/ChipInput.tsx
      symbol: ChipInput
    - scanner: react
      file: src/shared/web/components/Modal.tsx
    - scanner: typescript
      file: src/shared/web/components/Modal.tsx
    - scanner: react
      file: src/shared/web/components/PropertySelect.tsx
    - scanner: typescript
      file: src/shared/web/components/PropertySelect.tsx
      symbol: PropertySelect
    - scanner: react
      file: src/shared/web/components/SuccessToast.tsx
    - scanner: typescript
      file: src/shared/web/components/SuccessToast.tsx
      symbol: SuccessToast
    - scanner: react
      file: src/shared/web/components/ui/Button.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/Button.tsx
    - scanner: react
      file: src/shared/web/components/ui/Collapsible.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/Collapsible.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/controls.ts
    - scanner: react
      file: src/shared/web/components/ui/Drawer.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/Drawer.tsx
    - scanner: react
      file: src/shared/web/components/ui/IconButton.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/IconButton.tsx
    - scanner: react
      file: src/shared/web/components/ui/icons.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/icons.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/index.ts
    - scanner: react
      file: src/shared/web/components/ui/motion.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/motion.tsx
    - scanner: react
      file: src/shared/web/components/ui/SegmentedControl.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/SegmentedControl.tsx
    - scanner: react
      file: src/shared/web/components/ui/SelectPopover.tsx
    - scanner: typescript
      file: src/shared/web/components/ui/SelectPopover.tsx
    - scanner: typescript
      file: src/shared/web/hooks/useOutsideDismiss.ts
      symbol: useOutsideDismiss
  color: pink
  icon: form
description: Buttons, menus, drawers, dialogs and fields used on every page
---

The basic pieces that make all pages look and behave the same: buttons, icons, segmented controls, select lists, action menus, drawers, dialogs, success messages, label filters and tag fields, with their motion and keyboard behaviour. They get their values and actions from the page and load no data.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/web/components/LabelFilterDropdown.tsx](../../../../../../../../src/features/tasks/web/components/LabelFilterDropdown.tsx) | [src/features/tasks/web/components/TaskFilterPanel.tsx](../../../../../../../../src/features/tasks/web/components/TaskFilterPanel.tsx) | Reports label filter changes | React props |
| [src/features/tasks/web/components/LabelFilterDropdown.tsx](../../../../../../../../src/features/tasks/web/components/LabelFilterDropdown.tsx) | [src/features/documents/web/components/DocumentationIndex.tsx](../../../../../../../../src/features/documents/web/components/DocumentationIndex.tsx) | Reports label filter changes | React props |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/web/components/LabelFilterDropdown.tsx](../../../../../../../../src/features/tasks/web/components/LabelFilterDropdown.tsx) | [src/features/documents/web/components/DocumentationIndex.tsx](../../../../../../../../src/features/documents/web/components/DocumentationIndex.tsx) | Invokes supplied callback: onChange | react |
| [src/features/tasks/web/components/LabelFilterDropdown.tsx](../../../../../../../../src/features/tasks/web/components/LabelFilterDropdown.tsx) | [src/features/tasks/web/components/TaskFilterPanel.tsx](../../../../../../../../src/features/tasks/web/components/TaskFilterPanel.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/ChipInput.tsx](../../../../../../../../src/shared/web/components/ChipInput.tsx) | [src/features/documents/web/components/DocumentationDetail.tsx](../../../../../../../../src/features/documents/web/components/DocumentationDetail.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/ChipInput.tsx](../../../../../../../../src/shared/web/components/ChipInput.tsx) | [src/features/tasks/web/components/TaskProperties.tsx](../../../../../../../../src/features/tasks/web/components/TaskProperties.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/app/web/components/BrowserFrame.tsx](../../../../../../../../src/app/web/components/BrowserFrame.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/features/decisions/web/components/DecisionDetail.tsx](../../../../../../../../src/features/decisions/web/components/DecisionDetail.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/features/documents/web/components/DocumentationDetail.tsx](../../../../../../../../src/features/documents/web/components/DocumentationDetail.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/features/milestones/web/hooks/useMilestoneActions.tsx](../../../../../../../../src/features/milestones/web/hooks/useMilestoneActions.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/features/overview/web/components/ProjectOverview.tsx](../../../../../../../../src/features/overview/web/components/ProjectOverview.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/features/settings/web/components/Settings.tsx](../../../../../../../../src/features/settings/web/components/Settings.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/SuccessToast.tsx](../../../../../../../../src/shared/web/components/SuccessToast.tsx) | [src/features/tasks/web/hooks/useDependencyCleanupNotice.tsx](../../../../../../../../src/features/tasks/web/hooks/useDependencyCleanupNotice.tsx) | Invokes supplied callback: onDismiss | react |
| [src/shared/web/components/ui/SegmentedControl.tsx](../../../../../../../../src/shared/web/components/ui/SegmentedControl.tsx) | [src/features/workspaces/web/components/SuperprojectTasksView.tsx](../../../../../../../../src/features/workspaces/web/components/SuperprojectTasksView.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/ui/SegmentedControl.tsx](../../../../../../../../src/shared/web/components/ui/SegmentedControl.tsx) | [src/shared/web/components/MarkdownEditor.tsx](../../../../../../../../src/shared/web/components/MarkdownEditor.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/ui/SelectPopover.tsx](../../../../../../../../src/shared/web/components/ui/SelectPopover.tsx) | [src/features/milestones/web/hooks/useMilestoneActions.tsx](../../../../../../../../src/features/milestones/web/hooks/useMilestoneActions.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/ui/SelectPopover.tsx](../../../../../../../../src/shared/web/components/ui/SelectPopover.tsx) | [src/features/tasks/web/components/TasksPage.tsx](../../../../../../../../src/features/tasks/web/components/TasksPage.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/ui/SelectPopover.tsx](../../../../../../../../src/shared/web/components/ui/SelectPopover.tsx) | [src/features/tasks/web/components/TaskToolbar.tsx](../../../../../../../../src/features/tasks/web/components/TaskToolbar.tsx) | Invokes supplied callback: onChange | react |
| [src/shared/web/components/ui/SelectPopover.tsx](../../../../../../../../src/shared/web/components/ui/SelectPopover.tsx) | [src/shared/web/components/LanguageSwitcher.tsx](../../../../../../../../src/shared/web/components/LanguageSwitcher.tsx) | Invokes supplied callback: onChange | react |
