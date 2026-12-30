---
type: C4 Component
title: Docs and decisions
status: stable
tags:
  - web
  - pages
groma:
  id: docs-and-decisions
  parent: web-ui
  code:
    - scanner: react
      file: src/features/decisions/web/components/DecisionContent.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionContent.tsx
    - scanner: react
      file: src/features/decisions/web/components/DecisionDetail.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionDetail.tsx
      symbol: DecisionDetail
    - scanner: react
      file: src/features/decisions/web/components/DecisionEditor.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionEditor.tsx
      symbol: DecisionEditor
    - scanner: react
      file: src/features/decisions/web/components/DecisionLog.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionLog.tsx
      symbol: DecisionLog
    - scanner: react
      file: src/features/decisions/web/components/DecisionPageLayout.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionPageLayout.tsx
      symbol: DecisionPageLayout
    - scanner: react
      file: src/features/decisions/web/components/DecisionReader.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionReader.tsx
      symbol: DecisionReader
    - scanner: react
      file: src/features/decisions/web/components/DecisionReview.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionReview.tsx
    - scanner: react
      file: src/features/decisions/web/components/DecisionReviewDrawer.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionReviewDrawer.tsx
      symbol: DecisionReviewDrawer
    - scanner: react
      file: src/features/decisions/web/components/DecisionStatus.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/DecisionStatus.tsx
    - scanner: react
      file: src/features/decisions/web/components/SourceQuestionProperty.tsx
    - scanner: typescript
      file: src/features/decisions/web/components/SourceQuestionProperty.tsx
      symbol: SourceQuestionProperty
    - scanner: react
      file: src/features/documents/web/components/DocumentationDetail.tsx
    - scanner: typescript
      file: src/features/documents/web/components/DocumentationDetail.tsx
      symbol: DocumentationDetail
    - scanner: react
      file: src/features/documents/web/components/DocumentationIndex.tsx
    - scanner: typescript
      file: src/features/documents/web/components/DocumentationIndex.tsx
    - scanner: react
      file: src/features/records/web/components/RecordArchive.tsx
    - scanner: typescript
      file: src/features/records/web/components/RecordArchive.tsx
    - scanner: react
      file: src/features/records/web/components/RecordPage.tsx
    - scanner: typescript
      file: src/features/records/web/components/RecordPage.tsx
    - scanner: react
      file: src/features/records/web/components/RecordProjects.tsx
    - scanner: typescript
      file: src/features/records/web/components/RecordProjects.tsx
    - scanner: react
      file: src/features/records/web/components/RecordReadActions.tsx
    - scanner: typescript
      file: src/features/records/web/components/RecordReadActions.tsx
      symbol: RecordReadActions
    - scanner: react
      file: src/features/tasks/web/components/AmbiguousIdNotice.tsx
    - scanner: typescript
      file: src/features/tasks/web/components/AmbiguousIdNotice.tsx
      symbol: AmbiguousIdNotice
    - scanner: react
      file: src/shared/web/components/OpenInEditor.tsx
    - scanner: typescript
      file: src/shared/web/components/OpenInEditor.tsx
  color: orange
  icon: book
description: Lists, reads and edits project documents and decision records
---

The index pages list documents and decisions with search and filters. A record opens in a reader with its outline, properties and the records that link to it, and can be edited, archived, restored or, in a workspace, moved to another project. Proposed decisions can be accepted, rejected or replaced by a new one. A plain Markdown file can be adopted as a document. An ID that two files claim is reported instead of opening one of them.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/documents/web/components/DocumentationDetail.tsx](../../../../../../../../src/features/documents/web/components/DocumentationDetail.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Loads and saves docs | In-process call |
| [src/features/decisions/web/components/DecisionDetail.tsx](../../../../../../../../src/features/decisions/web/components/DecisionDetail.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Loads and saves decisions | In-process call |
| [src/features/documents/web/components/DocumentationDetail.tsx](../../../../../../../../src/features/documents/web/components/DocumentationDetail.tsx) | [src/shared/web/components/MermaidMarkdown.tsx](../../../../../../../../src/shared/web/components/MermaidMarkdown.tsx) | Renders doc Markdown | In-process call |
| [src/features/decisions/web/components/DecisionDetail.tsx](../../../../../../../../src/features/decisions/web/components/DecisionDetail.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Requests a data refresh | React props |
| [src/features/documents/web/components/DocumentationDetail.tsx](../../../../../../../../src/features/documents/web/components/DocumentationDetail.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Requests a data refresh | React props |
| [src/features/documents/web/components/DocumentationDetail.tsx](../../../../../../../../src/features/documents/web/components/DocumentationDetail.tsx) | [src/shared/web/components/MarkdownEditor.tsx](../../../../../../../../src/shared/web/components/MarkdownEditor.tsx) | Edits doc text | In-process call |
| [src/features/documents/web/components/DocumentationDetail.tsx](../../../../../../../../src/features/documents/web/components/DocumentationDetail.tsx) | [src/shared/web/hooks/useLinkExitGuard.ts](../../../../../../../../src/shared/web/hooks/useLinkExitGuard.ts) | Guards unsaved edits | In-process call |
| [src/features/decisions/web/components/DecisionDetail.tsx](../../../../../../../../src/features/decisions/web/components/DecisionDetail.tsx) | [src/features/decisions/domain/decision-lifecycle.ts](../../../../../../../../src/features/decisions/domain/decision-lifecycle.ts) | Checks allowed actions | Shared code |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/documents/web/components/DocumentationIndex.tsx](../../../../../../../../src/features/documents/web/components/DocumentationIndex.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Invokes supplied callback: onRetry | react |
| [src/features/documents/web/components/DocumentationIndex.tsx](../../../../../../../../src/features/documents/web/components/DocumentationIndex.tsx) | [src/features/workspaces/web/components/WorkspaceRecords.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceRecords.tsx) | Invokes supplied callback: onRetry | react |
