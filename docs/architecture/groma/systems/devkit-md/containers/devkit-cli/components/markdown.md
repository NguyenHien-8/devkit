---
type: C4 Component
title: Markdown format
status: stable
tags:
  - storage
groma:
  id: markdown
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/tasks/domain/acceptance-criteria.ts
    - scanner: typescript
      file: src/features/tasks/domain/task-comment.ts
      symbol: commentInputError
    - scanner: typescript
      file: src/infrastructure/markdown/document-file.ts
    - scanner: typescript
      file: src/infrastructure/markdown/document-title.ts
    - scanner: typescript
      file: src/infrastructure/markdown/frontmatter.ts
    - scanner: typescript
      file: src/infrastructure/markdown/parser.ts
    - scanner: typescript
      file: src/infrastructure/markdown/section-titles.ts
    - scanner: typescript
      file: src/infrastructure/markdown/serializer.ts
    - scanner: typescript
      file: src/infrastructure/markdown/structured-sections.ts
    - scanner: typescript
      file: src/infrastructure/markdown/task-body.ts
    - scanner: typescript
      file: src/infrastructure/markdown/task-questions.ts
    - scanner: typescript
      file: src/infrastructure/markdown/prose-comments.ts
    - scanner: typescript
      file: src/infrastructure/markdown/task-list.ts
  technology: gray-matter, YAML
  color: yellow
  icon: document
description: Parses and writes task, doc and decision Markdown with YAML frontmatter
---

Defines the on-disk format. The parser reads YAML frontmatter and the structured sections (description, acceptance criteria, Definition of Done, plan, notes, final summary, questions and comments, and the four sections of a decision) and tolerates hand-edited files. The serializer writes them back with a fixed field order so Git diffs stay small and readable. It can also read a Markdown file without DevKit fields as a document.
