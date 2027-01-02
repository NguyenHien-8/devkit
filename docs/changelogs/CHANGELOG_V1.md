# DevKit 1.x

[All major versions](../../CHANGELOG.md)

## Unreleased

### Added

- Explore [local Code Quality](../development/QUALITY.md#local-quality-dashboard) from the Browser, CLI and MCP. Inspect coverage trees, revision-bound source, test failures, trends, gates and provider settings from private observations.

- Plan and run [native coverage toolchains](../development/QUALITY.md#native-toolchains) across packages, with authorized version probes, separate test and export results, and provider-specific measurements in coverage history.

- Evaluate [coverage gates](../development/QUALITY.md#native-coverage-gates-and-reports) locally and in CI with inherited policies, patch and regression findings, offline reports and a shared PR summary.

- [Analyze coverage offline](../development/QUALITY.md#offline-coverage-analytics) by repository, package, module, directory or file. Compare snapshots, inspect changed executable units and find losses even when total coverage improves.

- Publish [verified line coverage](../development/QUALITY.md#codecov-publication) for `main` to Codecov and link the report from the README badge.

- Save and inspect [owner-scoped coverage history](../development/QUALITY.md#private-coverage-history), export eligible reports, verify or rebuild the index and preview cleanup while protecting evidence references.

- [Plan work across Roadmaps, Milestones, Specifications and Tasks](../guides/CLI-INSTRUCTIONS.md#collaborative-planning) through the CLI or authorized MCP tools. Inspect blockers and reassess affected evidence when requirements change. Existing standalone work stays independent.

- Provide [Bun, JavaScriptCore and TinyCC relinking sources](../../.github/license/README.md#corresponding-source-and-relinking) with executable releases and as a separate Nix output. Check the runtime revision and source archive before publishing.

- Inspect [multi-source coverage](../guides/CLI-INSTRUCTIONS.md#import-a-coverage-campaign) from LCOV, Cobertura, Istanbul, coverage.py, JaCoCo, Go and LLVM reports. Resolve producer roots and verified source maps, compare compatible measurements across passes and inspect missing sources and conflicts by repository, package and provider. Gate file measurement, module and changed-line coverage separately. CI validates Bun, Node and selected scanner artifacts and provides [native summaries and downloads](../development/QUALITY.md#native-coverage-on-github-actions). Windows temporary path aliases work for test reports, and artifact diagnostics distinguish file access, integrity and encoding failures.

- Store external records, maps and private Task checkpoints under each owner. Move complete subtrees with membership changes and [upgrade flat workspaces](../guides/EXTERNAL-STORAGE.md#upgrade-a-flat-workspace) with a verified preview and interruption recovery.

- Save private [Task Continuity checkpoints](../guides/TASK-CONTINUITY.md) when claiming work. Find active Tasks missing checkpoints, advance the next action on successful checks, detect changed build outputs and revalidate eligible test profiles across sessions.

- Run [local Code Quality checks](../guides/CLI-INSTRUCTIONS.md#code-quality) with explicit permission. Inspect providers and plan capabilities without running project code. Select a package root, run Biome, project type checks and Bun tests, and cite verified revision-scoped reports with optional LCOV. Run repository-defined test profiles with per-pass coverage, JUnit validation, a shared deadline and an output limit. GitHub Actions metadata is accepted in Bun reports. Invalid reports retain execution diagnostics. Hidden Git changes, unverified submodules and incomplete input evidence block reuse. [Quality profiles](../guides/CLI-INSTRUCTIONS.md#quality-profiles-and-gates) combine compatible checks, evaluate measured policies and share private evidence with Tasks, Specification reviews and Continuity.

- Group, rename and move external scopes in the Dashboard. Group external repositories into [Projects and Organizations](../guides/EXTERNAL-STORAGE.md#project-scopes), resolve a checkout from its working directory and inspect dependency evidence alongside the saved map. [Local MCP](../guides/EXTERNAL-STORAGE.md#local-mcp) now requires the 2026-07-28 stdio protocol and supports paginated queries, exact owner-qualified reads and separately authorized Task management. Dashboard changes require a current workspace revision. MCP hides invalidated grants and counts cancelled requests against the concurrency limit until their handlers finish.

- [Publish a read-only workspace](../guides/CLI-INSTRUCTIONS.md#browser-static-export) at a full Git revision. Browse selected projects and search their records in the Browser. Include active drafts explicitly with `--drafts`. Pages verifies the Browser, Architecture and generated assets together.

- Tick Markdown checkboxes directly in task and draft descriptions, plans, notes, final summaries and documents. The Browser queues clicks and rejects stale edits. Published views remain read-only.
- Türkçe joins the [Browser languages](../guides/ADVANCED-CONFIG.md), including the Markdown editor.

- [Browser and task views](../guides/CLI-INSTRUCTIONS.md#opening-a-previous-view) remember local choices. Sort by creation or due date without reordering records. Read public configuration with `config get` and `config list --json`.
- Architecture opens the saved map and lets you [preview changes](../architecture/README.md#review-a-scan), group unassigned files and apply updates per project. Live Scan previews edits with optional Auto Apply. The CLI supports `architecture scan --preview`. Use `browser --no-scan` to disable scanner sessions and plugin management and repeat `--theme-file` for session themes.
- DevKit requires data schema v2.2.0 for projects and workspaces. Older files are no longer upgraded on startup. `doctor --fix` repairs unambiguous task and draft sections. Terminal text fields use the same Unicode editing controls.

- Compare architecture changes with `devkit architecture view --changed`. External projects use their own source history with the shared, branch-independent map. Build any of the [26 scanner packages](../architecture/scanners/index.md) from DevKit and install it on demand.

- Manage one or more Git checkouts from a [central workspace](../guides/EXTERNAL-STORAGE.md) with branch-independent records and architecture maps. Use **Projects** in the local browser to initialize a folder, switch workspaces, import verified copies, and reconnect or restore projects by key. Other tabs must reload after a switch to avoid editing the wrong project.

- Setup, the Browser and the CLI prefer [locally built scanners](../architecture/scanners/index.md) for official names. Explicit npm, Git and directory selections remain available.

### Changed

- Explore coverage with Sunburst, Grid or Icicle charts and jump to measured files with snapshot-scoped search suggestions.

- Align Browser shell, sidebar, content, panel and hover backgrounds in Light and Dark modes while retaining DevKit accents and saved theme choices.

- Align [development and CI tools](../development/DEVELOPMENT.md#local-development) on TypeScript 7.1.2 and Node.js 26.15.1 LTS. Angular, JavaScript, React and Vue scanners now ship the matching TypeScript 7.1.2 WebAssembly compiler. Bun stays at 1.5.0.
- Correct OpenTUI's FFI peer declaration for TypeScript 7.1.2 and restore pinned comparisons for adapted scanner sources, grammars and regression suites.

- Keep compilation, local exports and runtime independent of [third-party notices](../../.github/license/README.md). Verify notices and revision-specific source instructions separately for release downloads, Pages, Nix and scanner tarballs. Architecture Info lists dependency names, links and versions. Board export appends a new section when README markers are absent.

- Check authored engine and scanner sources alongside Core and tooling. `bun run test` now follows the full Bun profile. Use `bun run test:focused` for filters and [install the isolated scanner dependencies](../development/DEVELOPMENT.md#local-development) before type checking. [Coverage reports](../development/QUALITY.md) distinguish unmeasured sources and preserve native JUnit and LCOV alongside revision-bound line results.

- Record writes, Git operations, workspace updates, scanner installs and Browser exports share native directory locks with heartbeats and stale lock recovery.

- The Browser starts in Dark with the Architecture palette. [Map settings](../architecture/README.md#appearance) expose Blueprint, Auto and custom themes in live and published views. Explicit Light and Dark choices persist across navigation.
- DevKit reads architecture bundles with `okf_version: "0.3"`. Use draft pages, group records and `config.json` for architecture settings. The DevKit workspace registry owns project membership, including nested projects and comparison snapshots.
- Browser setup uses the session-protected `/api/management` endpoints. Statistics return schema 2 with summaries, distributions, recent task references and bottlenecks. The MCP command and the Nix `devkit-md` alias have been removed.
- Use numeric or hierarchical task IDs, UTC timestamps ending in `Z` and marked Markdown sections. DevKit leaves unversioned instruction blocks untouched.

### Fixed

- Coverage trends leave gaps for incompatible measurements and divergent history. Test analytics requires an eligible case for recurrence and skips ambiguous case history. Coverage Explorer pages beyond 10,000 files independently of the analysis limit.

- Code Quality groups findings by file, separates unavailable comparisons from zero losses and identifies each historical gate target. Compatible refreshes keep results mounted and flag failed updates.

- Repository coverage history spaces observations by elapsed time and leaves gaps between incomparable runs. Responsive coverage maps show measured counts, clearer hierarchy and file labels where space permits.

- Settings and other standalone Browser pages can render their project header outside a router while routed lists retain their compact titles.

- Code Quality shows actions relevant to each tab, separates effective rules and gates from repository settings, and keeps long chart paths readable.

- Keep the coverage explorer in place when switching groups or filtering by state. Tables fit their rows, chart details stay clear of the plot and evidence summaries flag comparison limits. The period selector remains available for empty results.

- Dashboard tabs now avoid blocking the first paint on layout measurements, and long task lists spend less time formatting local dates.

- Handle transient Windows directory recreation failures during concurrent Task commits within the existing lock retry budget.

- Reassess verified requirements when an indirect prerequisite changes or reopens. Task Continuity now reports linked planning changes and the current owner-local references on resume.

- [Task Continuity](../guides/TASK-CONTINUITY.md#storage-and-recovery) publishes the current and previous checkpoint IDs atomically. Resume and migration recover interrupted legacy saves from verified history while preserving the original snapshots.

- Windows Code Quality checks now collect results from commands that finish before DevKit can assign them to a job. A live process that cannot be supervised still fails the check.

- Reject incomplete storage recovery journals and nested path conflicts before moving records. Invalidate stale Browser, MCP and continuity sessions. Preserve archived checkpoint history during migration, reject stale previews and stop managed checks on owner lock loss.

- Windows record saves and title changes now handle temporary sharing conflicts on both the record and its staging file, including a System reader blocking replacement of the last hard link on NTFS. DevKit rechecks the checkout, revision and file identities before each retry and preserves existing readers on the old version.

- [Task Continuity](../guides/TASK-CONTINUITY.md) cancels checks on lock loss, recovers interrupted snapshots and tracks the actual files selected by test profiles. On Linux and macOS, managed checks now wait for the process group to exit within the cleanup deadline before releasing the recovery guard. A transient permission error during exit verification retries within that deadline. Persistent denial blocks confirmation. Reconcile obsolete pins and optional checks explicitly. A [live CLI session](../guides/TASK-CONTINUITY.md#keep-a-verification-session-open) now verifies that it ran each nonportable check before review or closure. Passing `--same-session` alone cannot authorize reuse.

- Live views detect new and replaced documents behind folder links even when Windows reports an unchanged directory timestamp.

- Architecture uses the DevKit product version and keeps scanner compatibility independent. The startup header shows the DevKit logo once, without the project name or version.

- Task and draft revisions now detect intervening edits even when the original values are restored. Reordering the board alone keeps the same revision.

- Task edits now stop and identify the invalid timestamp in `field_updated_at` or `workflow_history` before any history can be lost.
- Architecture scans recognize executables declared by build manifests and preserve application boundaries for names such as `tool.gemspec`, `apps/tool` and `Example.mq5`. When a scanner fails, explicit scans can still add healthy ownership without removing saved code or relationships.
- Architecture links now preserve ordered selections, cross-project relationships, source lines, flow steps, tag filters, revisions and display settings.
- The Browser keeps the Architecture map connected during startup and long scans, including when opening a workspace project or a linked project.
- The Go scanner assigns files to their nearest module even when a nested module has a single-letter directory name.
- Browser architecture maps enforce project access for linked and nested maps, source watchers, writes and scanner plugins.
- `doctor --fix` refuses invalid UTF-8 in tasks and drafts and checks the original bytes before replacing a file. Section repairs preserve the BOM and line endings.
- Architecture maps reserve less space around groups with internal links and dim background lines on dense maps. Parallel routes stay clear of buildings in narrow channels, fixing static exports that failed the routing safety check.
- JVM scanner packages retain their runtime license files when copied or moved. Windows scanner builds select the required JDK after Swift setup. Scanner settings reuse verified package metadata during discovery to avoid repeatedly hashing the same native runtime.
- Concurrent scanner installs now publish validated packages atomically in a platform-specific cache. Failed updates preserve the previous selection.
- Scanner outlines accept virtual files from project metadata and reject references that resolve outside the selected checkout, including through directory links.
- The Windows browser now opens projects under short directory names such as `RUNNER~1` while still rejecting linked paths.
- On Windows, status callbacks can use the shell supplied by Git for Windows when `sh` is missing from `PATH`. Linked worktree reads avoid repeated Git executable searches and extra launcher processes.

## v1.1.0 - 2026-12-29

### Added

- Architecture projects can keep the OKF map in `docs/architecture/groma/`. Existing `groma/` and `.groma/` projects still open without migration. [Architecture guide](https://github.com/NguyenHien-8/devkit/blob/2cc9452f9f3937184317b334e8ad951b6d27b71f/docs/architecture/README.md)
- The release workflow checks the selected tag against the package version and uses the matching entry in the tagged changelog for the release draft.

### Changed

- [Core and the embedded engine](https://github.com/NguyenHien-8/devkit/pull/1) now group code by feature. Local storage distinguishes project, data and Git checkout roots. Live caches subscribe to record writes independently.
- [Tests are grouped by type](https://github.com/NguyenHien-8/devkit/compare/bc372cd...d48e780). The [documentation index](https://github.com/NguyenHien-8/devkit/blob/2cc9452f9f3937184317b334e8ad951b6d27b71f/docs/README.md) links to the relocated guides, development notes and architecture map.
- [Repository scripts](https://github.com/NguyenHien-8/devkit/blob/2cc9452f9f3937184317b334e8ad951b6d27b71f/docs/development/DEVELOPMENT.md#repository-scripts) now keep tests with the tools they cover. CI runs four preparation checks in parallel and shares one Apple Silicon runner for the native build and platform tests.

## v1.0.0 - 2026-12-29

[Independent Foundation](https://github.com/NguyenHien-8/devkit/releases/tag/v1.0.0) was the first independent DevKit release. It brought Markdown project management and software architecture together in Git for developers and coding agents.

### Added

- Manage tasks, milestones, drafts, documents and architectural decisions from the CLI, browser or terminal. Plan work with Kanban boards, dependencies, progress tracking and statistics.
- Work across repositories and branches, use structured JSON and agent instructions, and share a static HTML export.
- Scan code and explore an embedded C4 architecture map backed by OKF Markdown. Follow task references to components and return from map pins to tasks in the same project or workspace.
- Install standalone x64 and ARM64 executables for Linux, Windows and macOS. The release includes SHA-256 checksums and signed, notarized macOS builds.

### Changed

- Established independent versioning, configuration, documentation and build workflows while preserving compatibility. Core and the engine share common functionality.

### Removed

- Removed inherited task history from DevKit's active project records.

[Installation and usage](https://github.com/NguyenHien-8/devkit/blob/v1.0.0/README.md) · [Development guide at release](https://github.com/NguyenHien-8/devkit/blob/v1.0.0/DEVELOPMENT.md)
