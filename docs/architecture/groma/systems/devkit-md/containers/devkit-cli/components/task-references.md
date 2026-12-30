---
type: C4 Component
title: Task references
status: stable
tags:
  - documents
groma:
  id: task-references
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/architecture/domain/groma-references.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-references.ts
    - scanner: typescript
      file: src/features/tasks/tui/task-architecture.ts
  color: pink
  icon: link
description: Recognizes what a task's references name, including Groma parts and flows
---

A reference in a task can be a file, a web address, a document, a decision, or a part or flow of the project's Groma map. This part decides which one it is, so the browser can open each in the right place. It reads the project's `groma/` folder when there is one. In the terminal it opens a popup with the parts of the map the task touches, found through its references and modified files.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/architecture/domain/groma-references.ts](../../../../../../../../src/features/architecture/domain/groma-references.ts) | [src/infrastructure/git/operations.ts](../../../../../../../../src/infrastructure/git/operations.ts) | Finds the repository root | In-process call |
| [src/features/architecture/domain/groma-references.ts](../../../../../../../../src/features/architecture/domain/groma-references.ts) | [src/infrastructure/markdown/frontmatter.ts](../../../../../../../../src/infrastructure/markdown/frontmatter.ts) | Reads Groma map files | In-process call |
| [src/features/tasks/domain/task-references.ts](../../../../../../../../src/features/tasks/domain/task-references.ts) | [src/features/records/domain/record-reference.ts](../../../../../../../../src/features/records/domain/record-reference.ts) | Recognizes record IDs | In-process call |
