---
type: C4 Component
title: Configuration
status: stable
groma:
  id: configuration
  parent: devkit-cli
  code:
    - scanner: typescript
      file: src/features/decisions/domain/decision-status.ts
      symbol: getDecisionStatusValues
    - scanner: typescript
      file: src/features/settings/domain/config-schema.ts
    - scanner: typescript
      file: src/features/settings/domain/priority-config.ts
    - scanner: typescript
      file: src/features/tasks/domain/cleanup-age.ts
      symbol: CLEANUP_AGE_OPTIONS
    - scanner: typescript
      file: src/features/tasks/domain/task-type-config.ts
    - scanner: typescript
      file: src/infrastructure/storage/config-serialization.ts
    - scanner: typescript
      file: src/infrastructure/system/version.ts
      symbol: getVersion
    - scanner: typescript
      file: src/shared/app-info.ts
      symbol: getPackageName
    - scanner: typescript
      file: src/shared/constants/index.ts
    - scanner: typescript
      file: src/shared/status.ts
    - scanner: typescript
      file: src/shared/terminal-status.ts
    - scanner: typescript
      file: src/infrastructure/storage/parse-config.ts
    - scanner: typescript
      file: src/features/settings/types/settings.ts
    - scanner: typescript
      file: src/features/settings/cli/config.ts
description: Config keys, defaults, statuses, priorities and task types
---

Defines the default folders and files, which config keys exist and where each one may be changed, and how `config.yml` is read and written. It also holds the rules every interface uses for statuses, the final done status, decision statuses, priorities and task types, and reports the running version.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/settings/cli/config.ts](../../../../../../../../src/features/settings/cli/config.ts) | [src/features/settings/domain/config-schema.ts](../../../../../../../../src/features/settings/domain/config-schema.ts) | Checks setting changes | devkit config |
