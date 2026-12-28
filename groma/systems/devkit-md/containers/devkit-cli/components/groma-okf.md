---
type: C4 Component
title: OKF architecture model
status: stable
groma:
  id: groma-okf
  parent: devkit-cli
  code:
    - scanner: typescript
      file: engines/groma/src/architecture-markdown.ts
    - scanner: typescript
      file: engines/groma/src/architecture-model.ts
    - scanner: typescript
      file: engines/groma/src/architecture-path.ts
    - scanner: typescript
      file: engines/groma/src/architecture-reader.ts
    - scanner: typescript
      file: engines/groma/src/architecture-watch.ts
      symbol: watchArchitecture
    - scanner: typescript
      file: engines/groma/src/assets.ts
    - scanner: typescript
      file: engines/groma/src/authoring-conflict.ts
    - scanner: typescript
      file: engines/groma/src/code-reference.ts
      symbol: codeReferencesOf
    - scanner: typescript
      file: engines/groma/src/config.ts
    - scanner: typescript
      file: engines/groma/src/curate-rename.ts
    - scanner: typescript
      file: engines/groma/src/curate-rewrites.ts
    - scanner: typescript
      file: engines/groma/src/curate.ts
    - scanner: typescript
      file: engines/groma/src/element-children.ts
      symbol: withDirectChildren
    - scanner: typescript
      file: engines/groma/src/element-links.ts
    - scanner: typescript
      file: engines/groma/src/element-order.ts
      symbol: compareSemanticElements
    - scanner: typescript
      file: engines/groma/src/empty-world.ts
    - scanner: typescript
      file: engines/groma/src/flow-authoring.ts
    - scanner: typescript
      file: engines/groma/src/flow-model.ts
    - scanner: typescript
      file: engines/groma/src/viewers/flows.ts
    - scanner: typescript
      file: engines/groma/src/groma-filesystem.ts
    - scanner: typescript
      file: engines/groma/src/group-model.ts
      symbol: resolveGroups
    - scanner: typescript
      file: engines/groma/src/group-upgrade.ts
      symbol: upgradeGroupFields
    - scanner: typescript
      file: engines/groma/src/group.ts
    - scanner: typescript
      file: engines/groma/src/markdown-emitter.ts
    - scanner: typescript
      file: engines/groma/src/movable.ts
      symbol: moveBlocker
    - scanner: typescript
      file: engines/groma/src/naming.ts
    - scanner: typescript
      file: engines/groma/src/okf-profile.ts
    - scanner: typescript
      file: engines/groma/src/project-markdown.ts
    - scanner: typescript
      file: engines/groma/src/project-profile.ts
    - scanner: typescript
      file: engines/groma/src/project-state.ts
    - scanner: typescript
      file: engines/groma/src/record-ids.ts
    - scanner: typescript
      file: engines/groma/src/relationship-markdown.ts
    - scanner: typescript
      file: engines/groma/src/relationship-storage.ts
    - scanner: typescript
      file: engines/groma/src/viewers/relationship-text.ts
    - scanner: typescript
      file: engines/groma/src/removable.ts
    - scanner: typescript
      file: engines/groma/src/remove.ts
    - scanner: typescript
      file: engines/groma/src/add.ts
    - scanner: typescript
      file: engines/groma/src/authoring.ts
    - scanner: typescript
      file: engines/groma/src/core.ts
      symbol: loadAnnotatedArchitecture
    - scanner: typescript
      file: engines/groma/src/edit.ts
    - scanner: typescript
      file: engines/groma/src/relation.ts
    - scanner: typescript
      file: engines/groma/src/search.ts
    - scanner: typescript
      file: engines/groma/src/types.ts
    - scanner: typescript
      file: engines/groma/src/tag-selection.ts
    - scanner: typescript
      file: engines/groma/src/tags.ts
    - scanner: typescript
      file: engines/groma/src/values.ts
    - scanner: typescript
      file: engines/groma/src/references.ts
description: Reads and edits C4 elements, relationships and flows in OKF Markdown
---

The model validates relationships and flow steps against stable element IDs. Filesystem access coordinates reads, migrations and writes to the Git-backed architecture records.

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/architecture-watch.ts](../../../../../../engines/groma/src/architecture-watch.ts) | [engines/groma/src/view-host.ts](../../../../../../engines/groma/src/view-host.ts) | Invokes supplied callback: onChange | typescript |
| [engines/groma/src/architecture-watch.ts](../../../../../../engines/groma/src/architecture-watch.ts) | [engines/groma/src/viewers/tui/plugin-settings.ts](../../../../../../engines/groma/src/viewers/tui/plugin-settings.ts) | Invokes supplied callback: onChange | typescript |
| [engines/groma/src/architecture-watch.ts](../../../../../../engines/groma/src/architecture-watch.ts) | [engines/groma/src/viewers/web/export.ts](../../../../../../engines/groma/src/viewers/web/export.ts) | Invokes supplied callback: onChange | typescript |
| [engines/groma/src/architecture-watch.ts](../../../../../../engines/groma/src/architecture-watch.ts) | [engines/groma/src/viewers/web/map-session.ts](../../../../../../engines/groma/src/viewers/web/map-session.ts) | Invokes supplied callback: onChange | typescript |

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [engines/groma/src/authoring.ts](../../../../../../engines/groma/src/authoring.ts) | [engines/groma/src/drafts/accept.ts](../../../../../../engines/groma/src/drafts/accept.ts) | Accepts planned parts and their code | In-process call |
| [engines/groma/src/core.ts](../../../../../../engines/groma/src/core.ts) | [engines/groma/src/supergraph.ts](../../../../../../engines/groma/src/supergraph.ts) | Combines project maps | In-process call |
