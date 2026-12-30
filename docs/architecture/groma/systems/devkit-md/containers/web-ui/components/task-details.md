---
type: C4 Component
title: Task details
status: stable
tags:
  - web
  - pages
groma:
  id: task-details
  parent: web-ui
  code:
    - scanner: react
      file: src/features/tasks/web/components/AcceptanceCriteriaEditor.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/AcceptanceCriteriaEditor.tsx
      symbol: AcceptanceCriteriaEditor
    - scanner: react
      file: src/features/tasks/web/components/DependencyGraphSection.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/DependencyGraphSection.tsx
      symbol: DependencyGraphSection
    - scanner: react
      file: src/features/tasks/web/components/DependencyInput.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/DependencyInput.tsx
      symbol: DependencyInput
    - scanner: react
      file: src/features/tasks/web/components/QuestionDecision.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/QuestionDecision.tsx
      symbol: QuestionDecision
    - scanner: react
      file: src/features/tasks/web/components/TaskDetails.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskDetails.tsx
      symbol: TaskDetails
    - scanner: react
      file: src/features/tasks/web/components/TaskFileList.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskFileList.tsx
    - scanner: react
      file: src/features/tasks/web/components/TaskFileViewer.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskFileViewer.tsx
      symbol: TaskFileViewer
    - scanner: react
      file: src/features/tasks/web/components/TaskPageLayout.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskPageLayout.tsx
    - scanner: react
      file: src/features/tasks/web/components/TaskProperties.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskProperties.tsx
    - scanner: react
      file: src/features/tasks/web/components/TaskQuestions.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskQuestions.tsx
      symbol: TaskQuestions
    - scanner: react
      file: src/features/tasks/web/components/TaskReferences.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskReferences.tsx
      symbol: TaskReferences
    - scanner: react
      file: src/features/tasks/web/components/TaskSections.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskSections.tsx
    - scanner: react
      file: src/features/tasks/web/components/TaskSession.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/TaskSession.tsx
      symbol: TaskSession
    - scanner: typescript
      file: src/features/tasks/web/lib/completion-prompt.ts
      symbol: saveWithCompletionPrompt
    - scanner: typescript
      file: src/shared/web/lib/code-tokens.ts
  color: orange
  icon: ticket
description: One task reader and editor for the panel and full page
---

A task session loads the selected task from its project. The panel and full page share the reader and editor for properties, descriptions, checklists, dependencies, questions, notes and references. A file the task names opens read-only in place of the text, and an answered question can become a decision. The same form creates tasks and drafts. The API client saves edits, and the session signals the app to refresh its data. Closing the reader returns to the previous view.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/tasks/web/components/TaskDetails.tsx](../../../../../../../../src/features/tasks/web/components/TaskDetails.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Saves task changes | In-process call |
| [src/features/tasks/web/components/TaskSections.tsx](../../../../../../../../src/features/tasks/web/components/TaskSections.tsx) | [src/shared/web/components/MermaidMarkdown.tsx](../../../../../../../../src/shared/web/components/MermaidMarkdown.tsx) | Renders task Markdown | In-process call |
| [src/features/tasks/web/components/TaskSession.tsx](../../../../../../../../src/features/tasks/web/components/TaskSession.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Reports task changes | React props |
| [src/features/tasks/web/components/TaskDetails.tsx](../../../../../../../../src/features/tasks/web/components/TaskDetails.tsx) | [src/features/tasks/web/components/SubtaskTree.tsx](../../../../../../../../src/features/tasks/web/components/SubtaskTree.tsx) | Shows subtasks | In-process call |
| [src/features/tasks/web/components/TaskSections.tsx](../../../../../../../../src/features/tasks/web/components/TaskSections.tsx) | [src/shared/web/components/MarkdownEditor.tsx](../../../../../../../../src/shared/web/components/MarkdownEditor.tsx) | Edits task text | In-process call |
| [src/features/tasks/web/components/TaskFileList.tsx](../../../../../../../../src/features/tasks/web/components/TaskFileList.tsx) | [src/features/architecture/web/lib/groma-links.ts](../../../../../../../../src/features/architecture/web/lib/groma-links.ts) | Links to the map | In-process call |
| [src/features/tasks/web/components/TaskProperties.tsx](../../../../../../../../src/features/tasks/web/components/TaskProperties.tsx) | [src/shared/web/components/PropertySelect.tsx](../../../../../../../../src/shared/web/components/PropertySelect.tsx) | Picks property values | In-process call |
| [src/features/tasks/web/components/TaskDetails.tsx](../../../../../../../../src/features/tasks/web/components/TaskDetails.tsx) | [src/features/tasks/domain/task-lifecycle.ts](../../../../../../../../src/features/tasks/domain/task-lifecycle.ts) | Checks allowed actions | Shared code |
| [src/features/tasks/web/components/TaskDetails.tsx](../../../../../../../../src/features/tasks/web/components/TaskDetails.tsx) | [src/features/tasks/domain/task-detail.ts](../../../../../../../../src/features/tasks/domain/task-detail.ts) | Builds the dependency graph | Shared code |
| [src/features/tasks/web/components/TaskReferences.tsx](../../../../../../../../src/features/tasks/web/components/TaskReferences.tsx) | [src/features/tasks/domain/task-references.ts](../../../../../../../../src/features/tasks/domain/task-references.ts) | Classifies references | Shared code |
