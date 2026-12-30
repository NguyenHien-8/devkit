---
type: C4 Component
title: Document and decision records
status: stable
tags:
  - documents
groma:
  id: document-decision-records
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/documents/services/document-adoption.ts
    - scanner: typescript
      file: src/infrastructure/storage/content-reader.ts
    - scanner: typescript
      file: src/features/decisions/domain/decision-lifecycle.ts
    - scanner: typescript
      file: src/features/decisions/domain/decision-input.ts
      symbol: assertDecisionInput
    - scanner: typescript
      file: src/features/documents/domain/document-lifecycle.ts
    - scanner: typescript
      file: src/features/decisions/types/decisions.ts
    - scanner: typescript
      file: src/features/documents/types/documents.ts
  color: pink
  icon: book
description: Reads documents and decisions and decides what each one allows
---

Core reads documents and decisions through this part. It joins the files in the working copy with the copies on recent branches and in linked worktrees, and keeps two records that claim one ID apart. It also holds the rules for both kinds: when a record can be edited, accepted, archived or restored, which decision replaced which, and which labels and folders are valid. `devkit doc adopt` uses it to turn an existing Markdown file into a document by adding an ID to its header.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/infrastructure/storage/content-reader.ts](../../../../../../../../src/infrastructure/storage/content-reader.ts) | [src/infrastructure/git/record-reader.ts](../../../../../../../../src/infrastructure/git/record-reader.ts) | Reads copies on branches | In-process call |
| [src/infrastructure/storage/content-reader.ts](../../../../../../../../src/infrastructure/storage/content-reader.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Lists local records | In-process call |
| [src/infrastructure/storage/content-reader.ts](../../../../../../../../src/infrastructure/storage/content-reader.ts) | [src/infrastructure/markdown/parser.ts](../../../../../../../../src/infrastructure/markdown/parser.ts) | Parses records | In-process call |
