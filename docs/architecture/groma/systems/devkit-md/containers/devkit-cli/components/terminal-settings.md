---
type: C4 Component
title: Terminal settings
status: stable
tags:
  - tui
groma:
  id: terminal-settings
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/settings/tui/settings-view.ts
      symbol: mountSettingsTab
  technology: neo-neo-bblessed
  color: yellow
  icon: settings
description: Settings tab of the terminal app
---

Shows the project settings in groups, such as workflow, board and editor, Git and branches, the browser server and the Definition of Done defaults. A changed value is saved to the config file at once; settings fixed at setup, such as the task prefix, are only shown. It can also open the config file in the developer's editor and switch the color theme of the terminal app.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/settings/tui/settings-view.ts](../../../../../../../../src/features/settings/tui/settings-view.ts) | [src/features/settings/domain/config-schema.ts](../../../../../../../../src/features/settings/domain/config-schema.ts) | Checks new values | In-process call |
| [src/features/settings/tui/settings-view.ts](../../../../../../../../src/features/settings/tui/settings-view.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Saves settings | In-process call |
