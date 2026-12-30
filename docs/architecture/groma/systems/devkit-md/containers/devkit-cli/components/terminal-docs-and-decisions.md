---
type: C4 Component
title: Terminal docs and decisions
status: stable
tags:
  - tui
groma:
  id: terminal-docs-and-decisions
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/decisions/tui/decisions-view.ts
      symbol: mountDecisionsTab
    - scanner: typescript
      file: src/features/documents/tui/docs-view.ts
      symbol: mountDocsTab
    - scanner: typescript
      file: src/shared/tui/markdown-document.ts
      symbol: viewMarkdownDocument
  technology: neo-neo-bblessed, @clack/prompts
  color: yellow
  icon: book
description: Docs and Decisions tabs of the terminal app
---

Each tab lists its records beside a reader and follows changes in the content store. People can search, filter documents by label and decisions by status, and create, edit, archive, restore or delete a record. They can also accept or reject a decision and adopt a plain Markdown file as a document. Editing opens the developer's editor. `devkit doc view` on a plain Markdown file opens a reader with its own short edit form.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/documents/tui/docs-view.ts](../../../../../../../../src/features/documents/tui/docs-view.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Changes documents | In-process call |
| [src/features/decisions/tui/decisions-view.ts](../../../../../../../../src/features/decisions/tui/decisions-view.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Changes decisions | In-process call |
| [src/features/documents/tui/docs-view.ts](../../../../../../../../src/features/documents/tui/docs-view.ts) | [src/features/documents/domain/document-lifecycle.ts](../../../../../../../../src/features/documents/domain/document-lifecycle.ts) | Checks allowed actions | In-process call |
