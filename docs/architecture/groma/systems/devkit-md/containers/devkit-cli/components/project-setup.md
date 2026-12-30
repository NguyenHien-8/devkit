---
type: C4 Component
title: Project setup
status: stable
tags:
  - cli
groma:
  id: project-setup
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/app/init.ts
    - scanner: typescript
      file: src/features/settings/cli/advanced-config-wizard.ts
    - scanner: typescript
      file: src/features/settings/cli/configure-advanced-settings.ts
      symbol: configureAdvancedSettings
  color: blue
  icon: settings
description: Creates projects and validates the data schema
---

CLI and Browser setup share project initialization. New projects and workspaces declare data schema v2.2.0. The configuration parser rejects missing and unsupported versions before records are changed. DevKit doctor checks compatible records and offers explicit repairs for clear Markdown section boundaries.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/app/init.ts](../../../../../../../../src/app/init.ts) | [src/infrastructure/storage/operations.ts](../../../../../../../../src/infrastructure/storage/operations.ts) | Creates the devkit folder | In-process call |
| [src/app/init.ts](../../../../../../../../src/app/init.ts) | [src/infrastructure/storage/parse-config.ts](../../../../../../../../src/infrastructure/storage/parse-config.ts) | Validates project schema | In-process call |
