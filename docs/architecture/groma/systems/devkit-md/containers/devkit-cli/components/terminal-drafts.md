---
type: C4 Component
title: Terminal drafts
status: stable
tags:
  - tui
groma:
  id: terminal-drafts
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/drafts/tui/drafts-view.ts
      symbol: mountDraftsTab
  technology: neo-neo-bblessed
  color: yellow
  icon: document
description: Drafts tab of the terminal app
---

Lists active and archived drafts beside a preview, with a search. People can create, edit, archive, restore and delete a draft, or promote it to a task. Promoting asks first when the task would start in the final status with unchecked acceptance criteria.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/drafts/tui/drafts-view.ts](../../../../../../../../src/features/drafts/tui/drafts-view.ts) | [src/app/devkit.ts](../../../../../../../../src/app/devkit.ts) | Edits and promotes drafts | In-process call |
| [src/features/drafts/tui/drafts-view.ts](../../../../../../../../src/features/drafts/tui/drafts-view.ts) | [src/features/tasks/tui/task-composer.ts](../../../../../../../../src/features/tasks/tui/task-composer.ts) | Opens the draft form | In-process call |
