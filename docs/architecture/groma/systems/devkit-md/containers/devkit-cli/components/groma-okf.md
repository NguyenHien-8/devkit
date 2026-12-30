---
type: C4 Component
title: OKF architecture model
status: stable
tags:
  - architecture
groma:
  id: groma-okf
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/shared/display-name.ts
    - scanner: typescript
      file: engines/groma/src/app/core.ts
      symbol: loadAnnotatedArchitecture
    - scanner: typescript
      file: engines/groma/src/features/authoring/add.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/authoring-conflict.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/authoring.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/curate-rename.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/curate-rewrites.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/curate.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/edit.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/group.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/movable.ts
      symbol: moveBlocker
    - scanner: typescript
      file: engines/groma/src/features/authoring/removable.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/remove.ts
    - scanner: typescript
      file: engines/groma/src/features/authoring/tag-selection.ts
    - scanner: typescript
      file: engines/groma/src/features/model/architecture-model.ts
    - scanner: typescript
      file: engines/groma/src/features/model/code-reference.ts
      symbol: codeReferencesOf
    - scanner: typescript
      file: engines/groma/src/features/model/element-children.ts
      symbol: withDirectChildren
    - scanner: typescript
      file: engines/groma/src/features/model/element-links.ts
    - scanner: typescript
      file: engines/groma/src/features/model/element-order.ts
      symbol: compareSemanticElements
    - scanner: typescript
      file: engines/groma/src/features/model/empty-world.ts
    - scanner: typescript
      file: engines/groma/src/features/model/group-model.ts
      symbol: resolveGroups
    - scanner: typescript
      file: engines/groma/src/features/model/references.ts
    - scanner: typescript
      file: engines/groma/src/features/model/tags.ts
    - scanner: typescript
      file: engines/groma/src/features/model/types.ts
    - scanner: typescript
      file: engines/groma/src/features/okf/architecture-markdown.ts
    - scanner: typescript
      file: engines/groma/src/features/okf/architecture-reader.ts
    - scanner: typescript
      file: engines/groma/src/features/okf/markdown-emitter.ts
    - scanner: typescript
      file: engines/groma/src/features/okf/okf-profile.ts
    - scanner: typescript
      file: engines/groma/src/features/okf/record-ids.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/flow-authoring.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/flow-model.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/relation.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/relationship-markdown.ts
    - scanner: typescript
      file: engines/groma/src/features/relationships/relationship-storage.ts
    - scanner: typescript
      file: engines/groma/src/features/search/search.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/flows.ts
    - scanner: typescript
      file: engines/groma/src/features/visualization/shared/relationship-text.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/project-markdown.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/project-profile.ts
    - scanner: typescript
      file: engines/groma/src/features/workspaces/project-state.ts
    - scanner: typescript
      file: engines/groma/src/infrastructure/architecture-path.ts
    - scanner: typescript
      file: engines/groma/src/infrastructure/architecture-watch.ts
      symbol: watchArchitecture
    - scanner: typescript
      file: engines/groma/src/infrastructure/config.ts
    - scanner: typescript
      file: engines/groma/src/infrastructure/groma-filesystem.ts
    - scanner: typescript
      file: engines/groma/src/shared/assets.ts
    - scanner: typescript
      file: engines/groma/src/shared/naming.ts
    - scanner: typescript
      file: engines/groma/src/shared/values.ts
    - scanner: typescript
      file: engines/groma/src/infrastructure/architecture-location.ts
  color: violet
  icon: model
description: Reads and edits C4 elements, relationships and flows in OKF Markdown
---

The model validates relationships and flow steps against stable element IDs. Filesystem access coordinates reads, migrations and writes to the Git-backed architecture records.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/infrastructure/architecture-watch.ts](../../../../../../../../engines/groma/src/infrastructure/architecture-watch.ts) | [engines/groma/src/app/view-host.ts](../../../../../../../../engines/groma/src/app/view-host.ts) | Invokes supplied callback: onChange | typescript |
| [engines/groma/src/infrastructure/architecture-watch.ts](../../../../../../../../engines/groma/src/infrastructure/architecture-watch.ts) | [engines/groma/src/features/settings/tui/plugin-settings.ts](../../../../../../../../engines/groma/src/features/settings/tui/plugin-settings.ts) | Invokes supplied callback: onChange | typescript |
| [engines/groma/src/infrastructure/architecture-watch.ts](../../../../../../../../engines/groma/src/infrastructure/architecture-watch.ts) | [engines/groma/src/features/export/web/export.ts](../../../../../../../../engines/groma/src/features/export/web/export.ts) | Invokes supplied callback: onChange | typescript |
| [engines/groma/src/infrastructure/architecture-watch.ts](../../../../../../../../engines/groma/src/infrastructure/architecture-watch.ts) | [engines/groma/src/features/visualization/web/map-session.ts](../../../../../../../../engines/groma/src/features/visualization/web/map-session.ts) | Invokes supplied callback: onChange | typescript |

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/features/authoring/authoring.ts](../../../../../../../../engines/groma/src/features/authoring/authoring.ts) | [engines/groma/src/features/drafts/accept.ts](../../../../../../../../engines/groma/src/features/drafts/accept.ts) | Accepts planned parts and their code | In-process call |
| [engines/groma/src/app/core.ts](../../../../../../../../engines/groma/src/app/core.ts) | [engines/groma/src/features/workspaces/supergraph.ts](../../../../../../../../engines/groma/src/features/workspaces/supergraph.ts) | Combines project maps | In-process call |
