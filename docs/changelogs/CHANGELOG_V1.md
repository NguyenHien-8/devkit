# DevKit 1.x

[All major versions](../../CHANGELOG.md)

## Unreleased

### Added

- Architecture projects can keep the OKF map in `docs/architecture/groma/`. Existing `groma/` and `.groma/` projects still open without migration. [Architecture guide](../architecture/README.md)
- The release workflow checks the selected tag against the package version and uses the matching entry in the tagged changelog for the release draft.

### Changed

- [Core and the embedded engine](https://github.com/NguyenHien-8/devkit/pull/1) now group code by feature. Local storage distinguishes project, data and Git checkout roots. Live caches subscribe to record writes independently.
- [Tests are grouped by type](https://github.com/NguyenHien-8/devkit/compare/bc372cd...d48e780). The [documentation index](../README.md) links to the relocated guides, development notes and architecture map.

## v1.0.0 - 2026-12-29

[Independent Foundation](https://github.com/NguyenHien-8/devkit/releases/tag/v1.0.0) was the first independent DevKit release. It brought Markdown project management and software architecture together in Git for developers and coding agents.

### Added

- Manage tasks, milestones, drafts, documents and architectural decisions from the CLI, browser or terminal. Plan work with Kanban boards, dependencies, progress tracking and statistics.
- Work across repositories and branches, use structured JSON and agent instructions, and share a static HTML export.
- Scan code and explore an embedded C4 architecture map backed by OKF Markdown. Follow task references to components and return from map pins to tasks in the same project or workspace.
- Install standalone x64 and ARM64 executables for Linux, Windows and macOS. The release includes SHA-256 checksums and signed, notarized macOS builds.

### Changed

- Established independent versioning, configuration, documentation and build workflows while retaining upstream attribution, licensing and compatibility. Core and the engine share common functionality.

### Removed

- Removed inherited backlog history from the active project records.

[Installation and usage](https://github.com/NguyenHien-8/devkit/blob/v1.0.0/README.md) · [Development guide at release](https://github.com/NguyenHien-8/devkit/blob/v1.0.0/DEVELOPMENT.md)
