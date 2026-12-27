---
id: BACK-402
title: Support project-local custom devkit directories
status: Done
assignee:
  - '@codex'
created_date: '2026-03-14 19:55'
updated_date: '2026-03-21 13:19'
labels: []
dependencies: []
references:
  - 'https://github.com/MrLesk/Backlog.md/issues/334'
  - 'https://github.com/MrLesk/Backlog.md/issues/215'
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Allow DevKit to initialize and discover its project-local devkit folder and configuration using deterministic project-root signals. The canonical discovery mechanism should support `devkit/`, `.devkit/`, and a root-level `devkit.config.yml` file that can declare `devkit_directory` for custom project-relative devkit folders.

Relevant implementation areas:
- `/Users/alex/projects/DevKit/src/file-system/operations.ts`
- `/Users/alex/projects/DevKit/src/utils/find-devkit-root.ts`
- `/Users/alex/projects/DevKit/src/cli.ts`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Project root discovery recognizes root `devkit.config.yml` as a valid devkit marker alongside `devkit/` and `.devkit/.`
- [x] #2 If root `devkit.config.yml` exists, it is the canonical config file. When it contains `devkit_directory`, DevKit resolves the devkit folder from that project-relative path.
- [x] #3 If root `devkit.config.yml` exists but omits `devkit_directory`, DevKit falls back to `devkit/` then `.devkit/` inside the same project root.
- [x] #4 If root `devkit.config.yml` does not exist, DevKit falls back to the folder-local model using `devkit/config.yml` or `.devkit/config.yml`.
- [x] #5 CLI init and web init support `devkit/`, `.devkit/`, and custom project-relative folders via root `devkit.config.yml`, and non-interactive CLI supports the same explicitly.
- [x] #6 The previous user-profile devkit-directory model is removed from code, tests, and task documentation.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Introduce a project-root resolver that recognizes `devkit.config.yml`, `devkit/`, and `.devkit/` in canonical order.
2. Refactor filesystem config load/save accessors and config watchers so root `devkit.config.yml` is canonical when present, while legacy folder-local configs remain supported when root config is absent.
3. Update CLI init, web init, and shared init logic so built-in folders and custom project-relative folders are configured through root `devkit.config.yml`, with matching non-interactive flags.
4. Remove user-profile devkit discovery code and tests, add regression coverage for root-config discovery/preference, and validate the branch with targeted and full-suite checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implementation will treat root `devkit.config.yml` as the canonical per-project discovery mechanism and preserve legacy folder-local configs only when the root config is absent.

Fixing init so custom devkit directories always require root config discovery in shared initialization, even when API callers omit `configLocation`.

Fixing the public Core.initializeProject API so custom devkit directories remain discoverable by forcing root devkit.config.yml for custom paths there as well.

Refactoring the public Core.initializeProject path to delegate to the shared init implementation so devkit folder/config rules are defined in one place rather than duplicated in core/devkit.ts.

Fixing shared init so built-in devkitDirectorySource values (`devkit` / `.devkit`) are honored even when callers omit the redundant devkitDirectory string.

Fixing shared init to infer `custom` source from a non-built-in devkitDirectory value when callers omit devkitDirectorySource, so API callers still get root config discovery.

Fixing root-config discovery so valid `devkit.config.yml` projects stay discoverable even when the configured devkit directory has not been created yet.

Fixing root detection so walking up from nested custom devkit folders requires a config marker instead of accepting any matching devkit directory name.

Fixing resolver fallback so an invalid placeholder root devkit.config.yml does not suppress an otherwise valid folder-local devkit config project.

Fixing built-in folder precedence so `devkit/` only wins over `.devkit/` when it has a config marker; otherwise resolution falls back to the built-in folder that actually contains devkit config.

Fixing shared init validation so devkitDirectorySource and devkitDirectory must agree when both are provided, preventing callers from smuggling a custom path under a built-in source.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Reworked `BACK-402` to use deterministic project-root discovery instead of the earlier user-profile devkit-directory model. DevKit root detection now recognizes `devkit.config.yml`, `devkit/`, and `.devkit/`, with root `devkit.config.yml` acting as the canonical config file when present. That root config can declare `devkit_directory` for custom project-relative devkit folders; otherwise DevKit falls back to `devkit/` then `.devkit/` within the same project.

Updated shared init, CLI init, web init, and filesystem config resolution so built-in folders and custom project-relative folders all flow through the root config model. Non-interactive CLI now supports explicit devkit-folder and config-location selection without relying on any user-profile setting.

Removed the previous user-profile devkit-directory discovery path from code, tests, and task documentation, and aligned the task record/guidance with the canonical root-config design.

Validation:
- `bunx tsc --noEmit`
- `bun run check .`
- `bun test`
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bunx tsc --noEmit passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->
