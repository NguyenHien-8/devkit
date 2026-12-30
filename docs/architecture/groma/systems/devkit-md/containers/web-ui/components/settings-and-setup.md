---
type: C4 Component
title: Settings and setup
status: stable
tags:
  - web
  - pages
groma:
  id: settings-and-setup
  parent: web-ui
  code:
    - scanner: react
      file: src/features/settings/web/components/InitializationAdvancedSettings.tsx
    - scanner: typescript
      file: src/features/settings/web/components/InitializationAdvancedSettings.tsx
    - scanner: react
      file: src/features/settings/web/components/Settings.tsx
    - scanner: typescript
      file: src/features/settings/web/components/Settings.tsx
      symbol: Settings
    - scanner: react
      file: src/features/settings/web/components/ProjectInitializationForm.tsx
    - scanner: typescript
      file: src/features/settings/web/components/ProjectInitializationForm.tsx
      symbol: ProjectInitializationForm
  color: orange
  icon: settings
description: Edit project settings, or initialize a project from the browser
---

Settings edits project configuration, Definition of Done defaults, Git options and browser preferences. Projects opens the local initialization form in a dialog. It submits the chosen storage layout and advanced options through the shared initialization API.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/settings/web/components/ProjectInitializationForm.tsx](../../../../../../../../src/features/settings/web/components/ProjectInitializationForm.tsx) | [src/features/workspaces/web/components/WorkspaceSetup.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceSetup.tsx) | Reports the project is ready | React props |
| [src/features/settings/web/components/Settings.tsx](../../../../../../../../src/features/settings/web/components/Settings.tsx) | [src/shared/web/lib/api.ts](../../../../../../../../src/shared/web/lib/api.ts) | Saves project settings | In-process call |
| [src/features/settings/web/components/Settings.tsx](../../../../../../../../src/features/settings/web/components/Settings.tsx) | [src/shared/web/components/LanguageSwitcher.tsx](../../../../../../../../src/shared/web/components/LanguageSwitcher.tsx) | Changes the language | In-process call |

## Derived relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/features/settings/web/components/ProjectInitializationForm.tsx](../../../../../../../../src/features/settings/web/components/ProjectInitializationForm.tsx) | [src/features/workspaces/web/components/WorkspaceSetup.tsx](../../../../../../../../src/features/workspaces/web/components/WorkspaceSetup.tsx) | Invokes supplied callback: onInitialized | react |
