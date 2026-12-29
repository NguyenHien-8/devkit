---
type: C4 Component
title: Project setup
status: stable
groma:
  id: project-setup
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/init.ts
    - scanner: typescript
      file: src/app/upgrade-v1.ts
    - scanner: typescript
      file: src/features/settings/cli/advanced-config-wizard.ts
    - scanner: typescript
      file: src/features/settings/cli/configure-advanced-settings.ts
      symbol: configureAdvancedSettings
description: Creates, configures and upgrades a project
---

`devkit init` creates the project folder and config, reserves ID prefixes and can add agent instructions. Browser setup uses the same initialization. `devkit config` manages settings for Git, cross-branch work, IDs, the editor and the browser. The first 2.0 command in a 1.x project upgrades its data here: a task's old project field and a document's tags become labels, and finished tasks in the archive move to Completed. The config then records the data version, so the upgrade runs only once.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/init.ts](../../../../../../../../src/app/init.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Creates the devkit folder | In-process call |
| [src/app/upgrade-v1.ts](../../../../../../../../src/app/upgrade-v1.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Converts 1.x records | In-process call |
