---
type: C4 Component
title: Settings and setup
status: stable
groma:
  id: settings-and-setup
  parent: web-ui
  code:
    - scanner: react
      file: src/features/settings/web/components/InitializationAdvancedSettings.tsx
    - scanner: typescript
      file: src/features/settings/web/components/InitializationAdvancedSettings.tsx
    - scanner: react
      file: src/features/settings/web/components/InitializationScreen.tsx
    - scanner: typescript
      file: src/features/settings/web/components/InitializationScreen.tsx
      symbol: InitializationScreen
    - scanner: react
      file: src/features/settings/web/components/Settings.tsx
    - scanner: typescript
      file: src/features/settings/web/components/Settings.tsx
      symbol: Settings
description: Edit project settings, or initialize a project from the browser
---

The settings page edits the project config, such as the project name, Definition of Done defaults, Git and Web UI options, and sets the language of the interface. When the server runs in a folder with no project, the setup screen collects the same choices as `devkit init` and initializes it.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/settings/web/components/Settings.tsx](../../../../../../../../src/features/settings/web/components/Settings.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Saves project settings | In-process call |
| [src/features/settings/web/components/InitializationScreen.tsx](../../../../../../../../src/features/settings/web/components/InitializationScreen.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Reports the project is ready | React props |
| [src/features/settings/web/components/Settings.tsx](../../../../../../../../src/features/settings/web/components/Settings.tsx) | [src/shared/web/components/LanguageSwitcher.tsx](../../../../../../../../src/shared/web/components/LanguageSwitcher.tsx) | Changes the language | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/settings/web/components/InitializationScreen.tsx](../../../../../../../../src/features/settings/web/components/InitializationScreen.tsx) | [src/app/web/App.tsx](../../../../../../../../src/app/web/App.tsx) | Invokes supplied callback: onInitialized | react |
