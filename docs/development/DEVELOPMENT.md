## Local Development

> **Development tools:** Bun 1.5.0, Node.js 26.15.1 LTS and TypeScript 7.1.2.

Use [`.node-version`](../../.node-version) for the local Node runtime. CI,
Pages, release scripts and Nix read the same pin. The hosted runner prepares
TLS trust before checkout using its own Node installation. The Core, Engine
and scanner workspaces use the same TypeScript compiler. Angular, JavaScript,
React and Vue bundle the synchronous TypeScript SDK and its matching WebAssembly
compiler. Keep both pins aligned in the scanner workspace. The TypeScript scanner
continues to use the asynchronous native SDK.

For OpenTUI, [the bun-ffi-structs patch](../../patches/bun-ffi-structs@0.3.1.patch)
pins the installed peer to the exact project compiler version. The lockfile
retains the registry declaration. Recheck the declarations and struct round trip
when changing the compiler and retire the patch once upstream supports it.

Run these commands to bootstrap the project:

```bash
bun install --frozen-lockfile --linker=isolated
bun install --cwd engines/groma/plugins --ignore-scripts --frozen-lockfile --linker=isolated
```

Bun 1.5.0 keeps the upstream Brotli decoder and compromised eMudhra
certificate fixes from Bun 1.4.4. Release executables embed that runtime;
updating a separate Bun installation does not patch an existing executable. CI
still constructs its own filtered certificate bundle for project-controlled
downloads. The Nix lock updater uses the pinned Node/npm build tools to
download its generator. Hosted runner trust during initial action preparation
remains the runner vendor's responsibility.

The shipped DevKit CLI delegates remote fetches to native Git. Git uses the
user's certificate, proxy and verification configuration. DevKit does not
replace the user's certificate store or impose its own HTTPS-proxy policy.
These environment settings remain the responsibility of the installed tools;
DevKit's build and release workflows manage their own download trust.

Run tests:

```bash
bun run test
```

### Test layout

Keep suites with the module they exercise. Choose the folder by the behavior
under test. Use `*.test.ts` or `*.test.tsx` for suites and keep reusable setup
in `support/`.

| Module | Test folders |
| --- | --- |
| `tests/` | `unit/` for isolated rules, `integration/` for project, filesystem, Git and workspace behavior, `cli/` for commands, `api/` for HTTP, `web/` for browser behavior, `tui/` for terminal views and `interactive/` for real terminal sessions |
| `engines/groma/tests/` | `unit/` for model and layout rules, `integration/` for OKF, scanning and project operations, `web/` for the viewer and `upstream/` for adapted regression suites |
| `engines/groma/plugins/tests/` | Scanner package, worker, installation and upgrade behavior. See [scanner qualification](#building-scanner-packages). |
| `scripts/**/tests/` | Node tooling suites and separately invoked host smoke tests |

Core fixtures live in `tests/fixtures/`. The engine keeps its
fixture tree in `engines/groma/test/fixtures/`. Use the sync script below
when updating pinned suites. The full CI runner discovers suites recursively
and runs DOM tests serially. The Architecture pass also includes the lightweight
[scanner upgrade regression](../../engines/groma/plugins/tests/scanner-upgrades.test.ts). The platform profile lists specific paths in
`scripts/ci/run-ci-tests.ts`. On Ubuntu, [test preparation](../../scripts/ci/prepare-tests.sh)
runs the tooling and Nix lock check, type check, lint and CLI bundle in parallel.
All four must pass before the test suite starts.

The Apple Silicon build and platform tests share one runner and upload JUnit
results. CI requests the release image, `macos-latest`, first. If GitHub reports
that no hosted runner acquired the job, rerun the failed job to request
`macos-15`. Both labels require Apple Silicon and are subject to GitHub capacity.
The check name stays stable across attempts. The Intel build runs separately.

Use `bun run test --plan` to inspect the same file selection as `quality:plan:full`.
Use `bun run test:platform` for the OS-sensitive subset. For a focused suite run
`bun run test:focused ./tests/unit/lanes.test.ts` or
`bun test ./engines/groma/tests/unit/sheet-compose.test.ts`.
See [quality checks and coverage](QUALITY.md) for pass ownership, exclusions and artifacts.

The four archive link tests create real file symlinks. On Windows, use a local
NTFS volume and Developer Mode for a regular terminal, or run only
`bun run test:archive-links` in an elevated terminal. A permission failure fails
the tests. Hard links and directory junctions cannot test relative file targets.

See the [reference coverage and attribution](REFERENCE-COVERAGE.md) for the embedded engine and Core adaptations.

## Repository scripts

Group tools under `scripts/` by responsibility. Keep each module's Node suites
and executable smoke checks in its own `tests/` directory. Run `bun run test:tooling`
to discover nested Node suites. Run the smoke checks separately
with the required binary or platform.

| Module | Responsibility |
| --- | --- |
| [architecture](../../scripts/architecture/) | Compare scanner packages and test coverage against a supplied local checkout |
| [benchmarks](../../scripts/benchmarks/) | Measure task loading |
| [build](../../scripts/build/) | Prepare Bun, build the CLI and smoke-test the executable |
| [ci](../../scripts/ci/) | Run CI profiles and interactive tests, check workflow trust and concurrent writes |
| [launcher](../../scripts/launcher/) | Locate and launch the platform binary from the npm package |
| [nix](../../scripts/nix/) | Filter trusted certificates and regenerate the dependency lock |
| [pages](../../scripts/pages/) | Publish the static site and pull request previews |
| [release](../../scripts/release/) | Prepare release notes, verify distribution materials and sign macOS builds |

Type-check with Bun's built-in checker:

```bash
bun run check:types
```

The root script runs `bun --check`, the engine's TypeScript and module checks, then
the scanner workspace's TypeScript check. Both installs above are required. For a root-only incremental check, use
`bun run check:types:incremental`. It skips the separate engine checks. Bun reuses results in
`tsconfig.bun-check.tsbuildinfo`, which Git ignores. TypeScript stays installed
for editor support.

Check formatting, imports and lint rules without changing files:

```bash
bun run check
```

This runs Bun's error-level lint on source, tests, shared code and scripts, then a full
[Biome check](../../biome.json) including authored TypeScript and JavaScript in the engine and plugins. CI calls the same script.
The [pre-commit hook](../../.husky/pre-commit) runs [lint-staged](../../package.json) with Biome `--write` on matching staged files.
Follow [commit hook verification](rules/verification.md#commit-hooks). Engine checks remain independent.
The `--no-script` flag selects Bun's built-in commands because this project
defines its own `check` and `lint` scripts. The project's `bun run lint` writes fixes.

Follow [Task-based Development](../../CONTRIBUTING.md#development-workflow) and record verification on the task before committing to `main`.
Before every development commit, [assess the change for Unreleased](../../CONTRIBUTING.md#changelog-and-release-preparation).

## Finding the owner of a change

Start at `src/app/cli.ts`, `src/app/api/`, `src/app/web/` or `src/app/tui/` for
process startup, routing and the application shell. Follow the command, route
or view into `src/features/<feature>/`. A feature keeps its domain rules, types,
services, CLI, API, Web and TUI code together where it needs them.

- Tasks own editing and board moves. Milestones own grouping and progress.
- Planning owns [Roadmaps, Specifications and requirement assessments](standards.md#planning-records).
  Drafts, documents and decisions own their respective lifecycles. Records
  owns links and changes spanning several kinds of record.
- Workspaces coordinate several project instances. Search, overview and
  statistics read project data. Settings owns configuration semantics.
  Agent instructions, export and architecture own their respective adapters.
- A surface can call the application services in `src/app/devkit.ts` and use
  the shell's shared options or navigation. Workspace services open a Core
  per project. Keep domain rules independent of the surface that calls them.
  Import a feature's types directly with `import type`. Keep general utilities
  in `src/shared/` and code shared with the engine in the root `shared/`.

For example, follow a task edit from `features/tasks/cli/edit.ts` through
Core to `features/tasks/services/task-update.ts` and the storage operations.
The browser and terminal reuse the project operations. Regression tests live
in `tests/`. Build tools and CI profiles live in `scripts/`. The root
workspace files, Nix flake, Git hooks and workflows stay at their tool paths.

### Local storage

`src/app/project-storage.ts` binds the filesystem, Git, branch reader, record
IDs and content reader to one project. A project switch replaces the binding.
Keep the three paths distinct when adding another filesystem location.

| Root | How it is used |
| --- | --- |
| Project | The selected project's directory anchors discovery and project-relative paths. `FileSystem.rootDir` returns this path. |
| Data | `localDataLocation` resolves the selected records directory. Storage derives record, archive and attachment paths from it. |
| Repository | `RepositoryRoots` finds Git checkouts. The project may have none. Linked record folders can belong to a different checkout or worktree. Stable reads check the actual folders even in filesystem-only mode. |

Keep configuration resolution, stable reads, record locks and atomic writes in
`src/infrastructure/storage/`. Markdown codecs handle the on-disk forms.
Use the existing write operations so path and revision checks run under the
appropriate lock. The content store subscribes to local record writes and
watches directories for external changes. It releases subscriptions on disposal.
For external bindings and group ownership, see [scope and transport](standards.md#scope-and-transport).

On Windows, if a reader blocks removal of the last name, a save may briefly
keep the old file under a second, randomly named `.devkit-<uuid>.tmp` link
beside the record. The Markdown name stays in place until the atomic rename.
Cleanup uses only the remaining retry budget. If a warning names a leftover
link, stop writers, close readers and inspect both files before retrying.
Preserve any unique data and verify ownership before removing only the
reported temporary link. Never remove the Markdown file or bulk-delete
temporary files. External storage rejects unresolved hard links.

## Architecture engine

The root Bun workspace includes `@devkit/architecture` and `@devkit/work-source`. The scanner SDK retains the `@groma/scanner` contract. The OKF 0.3 records retain their `groma` metadata. Use `bun src/app/cli.ts architecture view --plain` to inspect the map. The full CI profile runs the application and engine tests with `bun scripts/ci/run-ci-tests.ts --isolate --timeout=10000`.

Inside `engines/groma/src/`, `app/` wires the public entrypoints and shells.
Use `features/model/` and `features/okf/` for model and format changes.
Scanning owns discovery and reconciliation. Authoring, relationships,
validation, drafts, workspaces, visualization and export keep their respective
operations and views together. Keep engine code independent of Core. Integrate
through the workspace exports and the work-source contract. When moving a
worker, check both the source URL and the standalone build entry in
`scripts/build/build.ts`.

### Building scanner packages

DevKit reads the 26 first-party manifests at startup. Scanner code runs on demand.
The optional build workspace has its own frozen Bun lock and shares the engine SDK.
From the DevKit checkout, build only the packages needed for this host.

```sh
bun install --frozen-lockfile --linker=isolated
bun install --cwd engines/groma/plugins --ignore-scripts --frozen-lockfile --linker=isolated
bun run --cwd engines/groma/plugins typecheck
bun run --cwd engines/groma/plugins build php javascript
```

From the target project, substitute the absolute checkout path in `bun <checkout>/src/app/cli.ts architecture plugin add /absolute/path/to/engines/groma/plugins/dist/php`,
then run `bun <checkout>/src/app/cli.ts architecture scanner check` and `bun <checkout>/src/app/cli.ts architecture scan`.
Keep local package directories available. Only install trusted code.
See the [scanner inventory and limitations](../architecture/scanners/index.md).
The [scanner qualification action](../../.github/actions/qualify-scanners/action.yml)
uses the six native executable jobs. CI selects changed packages from the Git diff.
Shared scanner code and SDK changes select all affected hosts. Release verification
selects every supported package, including native workers, on each host. Swift
excludes Intel macOS. Linux x64 runs the full scanner suite for a complete selection.
The JVM workers compile for Java 21. The Maven fixture also requires a JDK
that supports `--release 25`. On Windows select the JDK after installing Swift,
which can reset `JAVA_HOME`. The package builder copies internal runtime links
as regular files so that moving a package preserves its license files.
To repeat a host check with the required toolchains installed, run
`bun scripts/architecture/qualify-scanners.ts dist/devkit php javascript`
(use `dist/devkit.exe` on Windows). It builds and tests those packages, adds them
by name and scans fresh fixtures with the compiled binary.

### Independent maintenance

DevKit builds, tests and runs its own engine, scanner sources and work source adapter.
The `scannerHost` field in `engines/groma/package.json` defines the scanner host
contract independently of the DevKit product version. Preserve the `@groma/scanner` package names and `compatibility.groma`
contract when maintaining plugins. Git tracks sources, manifests, locks, licenses and
fixtures. Generated packages, dependencies and compiler output stay out of Git.

The engine and scanner manifests declare AGPL-3.0. The [engine license](../../engines/groma/LICENSE)
matches the [DevKit license](../../LICENSE). Builds use package metadata and runtime
assets independently of the [third-party notice archive](../../.github/license/README.md).
Preserve vendor runtime contents and consult the archive when redistributing packages.

When changing a scanner, verify its manifest against the host catalog, rebuild
the affected packages and exercise the fixtures with the installed workers.
Check source ownership, authored relationships and scan failures before
running the full CI profile and compiled smoke tests.

For optional scanner comparisons, `bun scripts/architecture/sync-architecture.ts <reference-checkout>`
reads the maintenance `revision` in [upstream.json](../../scripts/architecture/upstream.json).
Use `--revision=<full-commit-sha>` to preview a target. Review the Git changes,
including removals and renames, then compare local adaptations with the base and
target. `--write` only applies reviewed mappings and stops on conflicts. Resolve
obsolete files and changes to reorganized engine modules manually.

The `reviewOnly` entries pin Git blob IDs for files maintained separately from
scanner code. Changes require manual review. The comparison never imports
these files or rewrites the notice archive.

For adapted scanner files and content-checked suites, `scannerAdaptations` records a SHA-256 digest of
the reference Git blob ID, one NUL byte and the local UTF-8 file with LF line
endings. The comparison stops if either side changes, including with `--write`.
Review the diff and run the affected scanner checks before updating the
corresponding digest, even for formatting changes. Run the comparison again
after formatting. Never copy a reference file over a shared implementation.

DevKit's own architecture map excludes `engines/groma/test/fixtures/`. Those
sample projects contain deliberate duplicates. Run the plugin lint command tests
to exercise duplicate detection on the samples as independent projects.

Build the selected local packages first. On a trusted reference only, run
`bun scripts/architecture/compare-scanners.ts <reference-checkout> php javascript`.
Use the same optional `--revision` to test a candidate. This runs code from a temporary
Git archive using installed dependencies. It compares fixture selection, observations,
ownership, operations, call evidence, relationships, OKF models, partial refreshes,
curation and Git comparisons. A pass covers only the selected fixtures.
Advance the single maintenance revision manually after reviewing changes, resolving
differences and passing affected regression and package checks. Neither command
advances the pin. Normal builds and CI need only the DevKit checkout.

## Repository and data boundaries

| Area | Owner and contents |
| --- | --- |
| Application and contracts | `src/`, `shared/` and `engines/groma/` contain the implementation. `src/features/settings/domain/config-schema.ts`, `src/infrastructure/storage/config-serialization.ts` and the Markdown readers define how existing files are interpreted. The embedded engine owns OKF interpretation and scanner compatibility. |
| Repository build and release | `package.json`, `bun.lock`, `flake.nix`, `scripts/` and `.github/workflows/` build and verify the product. Builds use the engine and scanner source in this repository. |
| Project records | `devkit/config.yml` and the task, doc, decision and milestone files are this checkout's project data. Workspace membership comes from project configuration. Other projects own their equivalent files and can choose a different data directory. Architecture Markdown and configuration under `docs/architecture/groma/` use OKF 0.3 with the existing `groma` metadata. |
| Runtime and generated files | Content indexes, watchers, lock files and scanner caches are runtime state. `dist/` and Pages artifacts are generated outputs. The Pages branch stores published copies of the board, the map and PR comparisons. The browser export is read-only and its included records become public when deployed. |

External Storage work needs an explicit contract for record identity and versioning, repository and workspace resolution, atomic writes and locking, Git and watcher semantics, access control, and compatibility with existing Markdown, OKF and attachments. Teardown, offline behavior and recovery must be specified before any storage or data changes.

## GitHub Pages

Enable **GitHub Actions** as the Pages source. The [Architecture workflow](../../.github/workflows/architecture.yml) publishes the board and the matching map from one default-branch revision. It retains the existing `/devkit/`, `/architecture/auto/` and `/comparison/pr-N/auto/` paths. Same-repository PRs request a comparison automatically. For a reviewed PR from a fork, run the workflow from `main` with its PR number.

The publisher uses the existing `groma-previews` branch as a store for the whole site. It recognizes the previous ownership marker and writes its DevKit marker on the next successful update. Keep the Pages environment restricted to the default branch and keep the preview job that reads PR content separate from publication.

Both publishing jobs use the `pages` concurrency group with `queue: max` so overlapping
updates wait their turn. Run `actionlint` from the repository root and `bun run test:tooling`
to check the workflows and the shared queue. Until [actionlint supports `queue`](https://github.com/rhysd/actionlint/issues/657),
[its configuration](../../.github/actionlint.yaml) filters only the unknown-key diagnostic for `queue` in the Architecture workflow.

## Standalone Builds

`bun run build` produces a standalone executable. CI and release workflows
build and test it with Bun 1.5.0 on the target operating system and CPU
architecture. The build uses bytecode and retains the JIT for scanner WebAssembly and the embedded Bun CLI for scanner installation. It includes the architecture workers, native bindings, browser renderer and agent guides.

The build embeds the browser files and sets the `embedded-browser` flag.
Only a source run of `bun src/app/cli.ts browser export` needs the browser builder.
Run `bun scripts/build/tests/smoke-compiled-build.ts dist/devkit "$(bun -p 'require("./package.json").version')"`
to check the packaged CLI, static export and live browser.
On macOS this also opens both task pages in WebKit and checks that the edited
task appears after the JavaScript runs.

For cross compilation, run `node scripts/build/prepare-bun-runtime.cjs <target>` with
patched Node first, then set `DEVKIT_BUILD_EXECUTABLE_PATH` to its printed
executable path. The helper verifies the official release SHA-256 before
extracting the target runtime. CI exports this path automatically, keeping
every target on the same verified Bun release.

Set `DEVKIT_BUILD_OUTDIR` to emit JavaScript and browser assets instead. Nix
and integration tests use this bundle path, which has no bytecode, AOT or
trimming.

## Nix Packaging

Install with `nix profile add github:NguyenHien-8/devkit#devkit`. For an existing profile, check the name with `nix profile list` and run `nix profile upgrade devkit` using the installed name. For a pinned flake input named `devkit`, run `nix flake update devkit` and rebuild your environment.

The optional `nix build .#relink` output supplies [runtime sources and relinking instructions](../../.github/license/README.md#corresponding-source-and-relinking) separately from `devkit`.

The flake uses bun2nix v2 to turn the repository's `bun.lock` into an offline
dependency cache. It applies `package.json`'s `patchedDependencies` through
bun2nix's patch helper, using the same patch files as Bun installation.
Regenerate `bun.nix` whenever `bun.lock` changes:

```bash
SSL_CERT_FILE=/path/to/incident-filtered-ca-bundle.pem bun run update-nix:ci
```

The command requires patched Node 26.12.1 or later and a readable, nonempty
filtered CA bundle before resolving the generator. Inside `nix develop`, it uses
the local bun2nix only after verifying version 2.1.2. Otherwise it requires npm
12.2.0 or later (CI and Nix pin 12.2.3) and downloads the exact bun2nix 2.1.2
package through native npm under that same Node, with explicit `--cafile` and `--strict-ssl=true`. npm retains
its normal authentication, registry and proxy configuration. The generator then
runs locally; it does not download packages through Bun. Commit the resulting
`bun.nix` change together with the lockfile change. bun2nix 2.1.2 requires
Bun lock format 1; update the existing lock instead of regenerating format 2.
Validate the package with:

```bash
nix build .#devkit
./result/bin/devkit --version
nix flake check
```

The package build also checks task creation, reading, listing, editing and failed-write exit status.
It starts the installed browser server and verifies that incompatible data is rejected without changing archived tasks. Lock
generation does not require Docker and package installation does not rewrite
Nix files.

The flake is intentionally limited to `x86_64-linux`, `aarch64-linux`, and
`aarch64-darwin`, which are the systems supported by the current Nixpkgs Bun
package. On x86_64 Linux, the application runs with the official Bun 1.5.0
unified x64 runtime. It requires SSE4.2 and selects CPU-specific paths at
runtime. Dependency installation, the non-compile bundle build, the development
shell, and the installed application all use that runtime. Project format and
lint commands use the Biome version pinned in `bun.lock` rather than a second
Nix-provided version. The development shell uses official Node.js LTS
archives with published SHA-256 digests and npm 12.2.3 from its integrity-pinned
registry archive. On Linux, `patchelf --no-sort` preserves the Node binary's header
order. The pinned Nixpkgs provides Brotli 1.2.1, which includes the decoder fix for
CVE-2026-111497 used by curl and Git.
The development shell pins tools without overriding the host's Git/npm
certificate or proxy settings. Build checks use their own filtered certificate
bundle. Commands that download dependencies use an explicit CA bundle as shown
above; entering the shell does not select that bundle for unrelated commands.

The Nix install check executes the packaged CLI natively and under QEMU's Ivy
Bridge CPU model. JSC's JIT is disabled only for the emulated check because it
is not reliable under QEMU user mode; normal packaged execution keeps JIT
enabled. A negative control verifies that the same emulated CPU rejects a
pinned AVX2-only Bun 1.3.13 archive before accepting the unified runtime.

## Agent instructions

DevKit uses the CLI for agent integration. Follow the [agent setup instructions](../guides/CLI-INSTRUCTIONS.md#agent-setup-for-existing-projects).

The agent guides live in `src/features/agent-instructions/guides/cli-instructions/`. To check the
instructions your agent sees, run `bun src/app/cli.ts agent-instructions` in the checkout or use the absolute path to that entry point in a test
project. From the checkout, open a guide with `bun src/app/cli.ts agent-instructions task-creation`.

## Release

DevKit ships standalone binaries through [GitHub Releases](https://github.com/NguyenHien-8/devkit/releases).
The root package stays private. The workflow embeds the version from `package.json` in all six binaries.
Run `gh workflow run release.yml --ref main -f mode=verify` for unsigned builds, smoke tests and checksums
in Actions. This default mode cannot publish a release.

### macOS release signing

The release workflow builds the Apple Silicon and Intel CLIs. Only the macOS release jobs need Apple credentials.
[Release](../../.github/workflows/release.yml) runs [the signing script](../../scripts/release/sign-macos.sh) before uploading
the binary to GitHub. Apple must accept the submission and the signed CLI must launch.
The ZIP is only for submission. macOS looks up the ticket online because
[Apple cannot attach a ticket to a standalone executable](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow).

1. Create a GitHub Actions environment named `macos-signing` in the repository settings.
   Under **Deployment branches and tags**, select **Selected branches and tags** and allow only the tag pattern `v*.*.*`.
2. In Xcode, use **Settings → Apple Accounts → Manage Certificates** to create or select a
   [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/).
   Export it with its private key as a password-protected `.p12`.
3. In [App Store Connect](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api),
   open **Users and Access → Integrations → App Store Connect API → Team Keys**. Generate a key with the
   **Developer** role. Save the `.p8` download, Key ID and Issuer ID. Keep both files outside the checkout.
4. Set the five environment secrets from a Mac. Replace the file paths below. The last three commands
   prompt for the export password, Key ID and Issuer ID.

```sh
repo=NguyenHien-8/devkit
base64 -i /path/to/certificate.p12 | gh secret set APPLE_CERTIFICATE_BASE64 -R "$repo" --env macos-signing
base64 -i /path/to/AuthKey_KEYID.p8 | gh secret set APPLE_NOTARY_KEY_BASE64 -R "$repo" --env macos-signing
gh secret set APPLE_CERTIFICATE_PASSWORD -R "$repo" --env macos-signing
gh secret set APPLE_NOTARY_KEY_ID -R "$repo" --env macos-signing
gh secret set APPLE_NOTARY_ISSUER_ID -R "$repo" --env macos-signing
```

### Publishing steps

1. Set the approved DevKit version in the root `package.json`. Run `bun run release:sync`
   to update `@devkit/architecture` and `bun.lock`. Review and commit these changes
   together. Builds and release verification reject mismatched versions without
   modifying the checkout.
   Prepare the [major changelog](../../CONTRIBUTING.md#changelog-and-release-preparation)
   and check the notes against the reviewed package version. Review the
   [distribution inventory](../../.github/license/README.md#before-distribution) in that commit. The workflow reads
   the matching section at the tagged commit, adds notice and source links and checks the draft body
   before publication. Configure signing, run unsigned checks and protect the tags.
2. When authorized, push a tag matching `v<package.json version>` on the reviewed commit. Leave Releases unpublished.
3. Run `gh workflow run release.yml --ref "$TAG" -f mode=signed` with that tag to test real Apple signing,
   notarization and all six smoke tests without publishing. An unsigned run does not verify Apple credentials.
4. Verify the signed run's `checksums` artifact and complete the corresponding-source and rights review.
   Set `DIGEST` to the reviewed `DEVKIT-NOTICES.txt` SHA-256. After approval, run
   `gh workflow run release.yml --ref "$TAG" -f mode=publish -f reviewed_notices="$DIGEST"`. This repeats the signed
   build, checks every binary and creates a draft. The workflow verifies the tag and the uploaded SHA-256
   digests of all six binaries, `DEVKIT-NOTICES.txt`, `DEVKIT-RELINK.tar.gz` and `SHA256SUMS` before publishing. If an upload or verification fails,
   inspect and discard the incomplete draft before retrying. Never publish it manually.

[← Back to README](../../README.md)
