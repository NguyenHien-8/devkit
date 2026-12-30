---
type: C4 Component
title: Record links
status: stable
tags:
  - documents
groma:
  id: record-links
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/decisions/domain/decision-source-question.ts
    - scanner: typescript
      file: src/features/records/domain/record-backlinks.ts
      symbol: computeRecordBacklinks
    - scanner: typescript
      file: src/features/records/domain/record-links.ts
    - scanner: typescript
      file: src/features/records/domain/record-reference.ts
  color: pink
  icon: link
description: Finds the links between tasks, documents and decisions
---

Works out which documents and decisions a task names, and which records point back to a document or decision, including records in other workspace projects. An ID in normal text counts as a link; an ID inside code or a Markdown link does not. A link to a record in another project carries that project's key, such as `api::decision-2`. When a target is missing or two records claim it, the result says so instead of guessing.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/records/domain/record-backlinks.ts](../../../../../../../../src/features/records/domain/record-backlinks.ts) | [src/infrastructure/storage/workspace.ts](../../../../../../../../src/infrastructure/storage/workspace.ts) | Finds workspace projects | In-process call |
| [src/features/records/domain/record-links.ts](../../../../../../../../src/features/records/domain/record-links.ts) | [src/features/decisions/domain/decision-lifecycle.ts](../../../../../../../../src/features/decisions/domain/decision-lifecycle.ts) | Follows replaced decisions | In-process call |
