---
type: C4 Component
title: Search dialog
status: stable
tags:
  - web
  - navigation
groma:
  id: search-dialog
  parent: web-ui
  code:
    - scanner: react
      file: src/features/search/web/components/SearchDialog.tsx
    - scanner: typescript
      file: src/features/search/web/components/SearchDialog.tsx
    - scanner: typescript
      file: src/features/search/web/hooks/useProjectSearches.ts
    - scanner: typescript
      file: src/features/search/web/utils/search-command-query.ts
  color: blue
  icon: search
description: Search over tasks, documents and decisions, opened with Ctrl or Cmd+K
---

Opens over any page from the sidebar or the keyboard. It sends the text to the server's search, groups the best matches by kind and opens the chosen record. Filters can be typed, such as `status:Done` or `type:decision`. In a workspace it asks every project at once and lists the answers by project; a project that could not be searched says why.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/search/web/components/SearchDialog.tsx](../../../../../../../../src/features/search/web/components/SearchDialog.tsx) | [src/app/web/components/SideNavigation.tsx](../../../../../../../../src/app/web/components/SideNavigation.tsx) | Invokes supplied callback: onClose | react |

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/search/web/components/SearchDialog.tsx](../../../../../../../../src/features/search/web/components/SearchDialog.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Searches each project | In-process call |
| [src/features/search/web/components/SearchDialog.tsx](../../../../../../../../src/features/search/web/components/SearchDialog.tsx) | [src/features/tasks/web/components/TaskLink.tsx](../../../../../../../../src/features/tasks/web/components/TaskLink.tsx) | Opens the chosen task | In-process call |
