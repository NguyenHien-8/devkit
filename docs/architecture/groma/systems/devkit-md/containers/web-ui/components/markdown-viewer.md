---
type: C4 Component
title: Markdown viewer
status: stable
tags:
  - web
  - controls
groma:
  id: markdown-viewer
  parent: web-ui
  code:
    - scanner: react
      file: src/features/tasks/web/contexts/TaskIdIndexContext.tsx
    - scanner: typescript
      file: src/features/tasks/web/contexts/TaskIdIndexContext.tsx
    - scanner: typescript
      file: src/features/tasks/web/utils/task-id-links.ts
    - scanner: react
      file: src/shared/web/components/MermaidMarkdown.tsx
    - scanner: typescript
      file: src/shared/web/components/MermaidMarkdown.tsx
      symbol: MermaidMarkdown
    - scanner: typescript
      file: src/shared/web/utils/mermaid.ts
      symbol: renderMermaidIn
    - scanner: typescript
      file: src/shared/web/utils/reading-markdown.ts
  technology: '@uiw/react-markdown-preview, Mermaid'
  color: pink
  icon: document
description: Renders Markdown with Mermaid diagrams and links to records
---

Renders task, document and decision Markdown in the browser and draws Mermaid diagrams. IDs of known tasks, documents and decisions become links that open the record in place. HTML in the text is shown as plain text and never runs.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/shared/web/components/MermaidMarkdown.tsx](../../../../../../../../src/shared/web/components/MermaidMarkdown.tsx) | [src/features/tasks/web/components/TaskLink.tsx](../../../../../../../../src/features/tasks/web/components/TaskLink.tsx) | Links to records | In-process call |
