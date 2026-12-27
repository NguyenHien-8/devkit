---
id: BACK-105
title: Remove dot from .devkit folder name
status: Done
assignee: []
created_date: '2025-07-03'
updated_date: '2025-07-06'
labels: []
dependencies: []
---

## Description

Currently tasks are stored in .devkit directory which is hidden. This causes issues with file referencing (e.g., Claude's @ tool) and user interaction outside the CLI. Remove the dot to make it a visible 'devkit' folder.

**Migration Strategy**: Make the devkit directory configurable with 'devkit' as the new default. For backward compatibility, existing installations without the `devkitDirectory` config field will automatically default to '.devkit' to preserve existing folder structures. Users can manually migrate by renaming their folder and updating their config.

## Acceptance Criteria

- [x] Folder renamed from .devkit to devkit (now configurable with 'devkit' as default)
- [x] All documentation files updated to reference 'devkit' instead of '.devkit'
- [x] All test files updated to use 'devkit' instead of '.devkit'
- [x] All source code references updated from '.devkit' to 'devkit'
- [x] All functionality works correctly after the change
- [x] Made configurable via devkit_directory setting in config.yml
- [x] Backward compatibility maintained through configuration
- [x] Migration logic: configs without devkitDirectory field default to '.devkit' for backward compatibility
- [x] New installations use 'devkit' as default directory name
- [x] Users can manually migrate by renaming folder and updating config

## Implementation Notes

**Approach taken:**
- Made the devkit directory configurable through a new `devkitDirectory` field in `DevKitConfig`
- Changed the default from ".devkit" to "devkit" in constants
- Implemented automatic migration logic to detect legacy configs and set them to use ".devkit"
- Updated all hardcoded references throughout the codebase to use the configurable directory

**Features implemented:**
- Configurable devkit directory via `devkit_directory` setting in config.yml
- Automatic backward compatibility migration that writes missing config field
- Updated FileSystem class to use async directory getters based on config
- Updated GitOperations to accept configurable directory parameter
- Updated CLI and core classes to use configurable directory paths

**Technical decisions and trade-offs:**
- **Simple migration approach**: Instead of complex folder detection, we simply auto-add `devkitDirectory: ".devkit"` to configs missing this field. This is much cleaner and avoids runtime fallbacks.
- **Explicit config updates**: The migration writes the config field permanently rather than using runtime defaults, ensuring clarity.
- **Manual user migration**: Users who want the new visible folder must manually rename and update config, giving them full control.

**Modified files:**
- `src/types/index.ts`: Added `devkitDirectory` field to DevKitConfig interface
- `src/constants/index.ts`: Changed DEFAULT_DIRECTORIES.DEVKIT from ".devkit" to "devkit"
- `src/file-system/operations.ts`: Added configurable directory logic and migration
- `src/core/devkit.ts`: Updated to use configurable directory for git operations
- `src/git/operations.ts`: Made stageDevKitDirectory accept directory parameter
- `src/cli.ts`: Updated to use configurable directory for remote task loading
- `src/core/cross-branch-tasks.ts`: Updated to use configurable directory paths
- `src/core/remote-tasks.ts`: Updated to use configurable directory paths
- All test files: Updated to use new "devkit" default
- All documentation files: Updated references from ".devkit" to "devkit"
