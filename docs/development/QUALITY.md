# Quality checks and coverage

Run the two frozen installs in [Local Development](DEVELOPMENT.md#local-development)
before using the full gates. Work from the checkout root.

## DevKit quality profiles

Inspect the [owner configuration](../../devkit/quality.json) with
`bun src/app/cli.ts quality profiles --json`. Preview with
`bun src/app/cli.ts quality plan --quality-profile focused --json`.
The focused selection combines Biome, the project type script and a measured
report-parser test. Use it when those three checks are applicable. For smaller
changes select just the affected checks. The `full` and `platform` selections
delegate to the existing native plans. The Architecture Map does not establish a
complete source-to-test mapping, so `affected` explicitly falls back to `full`.
Do not claim a narrowed test set from that fallback. See [gate evaluation and
private evidence](../guides/CLI-INSTRUCTIONS.md#quality-profiles-and-gates).

## Source ownership

| Command | Effective scope |
| --- | --- |
| `bun run check` | Bun error-level lint on Core, shared code, tests and scripts, then Biome across the checkout |
| `devkit quality biome --allow-execution --json` | The root Biome check with complete native JSON. The staged hook writes fixes on matching staged files. |
| `bun run check:types` or `devkit quality types --allow-execution --json` | Root Bun checker, engine TypeScript and module boundary check, scanner TypeScript |
| `bun run test:tooling` | Node tooling and independent checks on resolved TypeScript project membership, suite selection, staged formatting and CI |

[Biome](../../biome.json) covers TS, TSX, JS, JSX, MTS, CTS, MJS, CJS and JSON.
The engine retains two spaces, single quotes and minimal semicolons to match its
authored sources. Lint rules apply across modules. Git ignores dependencies, build
output and local caches. The engine's scanner input fixtures include intentionally
invalid code. The C# package lock is generated. Architecture records and agent
configuration are managed outside the code formatter. Core fixture helpers that
execute as TypeScript remain checked. Native worker languages, shell, Markdown
and other unsupported formats use their own tools.

[Project ownership](../../scripts/ci/tests/type-coverage.test.cjs) compares Git paths
with the direct roots from each resolved TypeScript configuration. Dependencies
can also be read through imports. Core owns shared code, repository scripts and
the two engine integrations that import Core's parameter properties. Architecture
retains erasable syntax for its other tests, helper, packages, scripts and sources.
The isolated plugin project owns scanner TypeScript including its C# packaging
script. JavaScript has Biome and runtime coverage. Inclusion through `allowJs`
alone does not imply strict JavaScript type checking. The scanner qualification
action also checks its installation on each affected native host.

## Test selection

- `bun run test` and the Code Quality `full` profile use the same [plan](../../scripts/ci/run-ci-tests.ts).
  Architecture runs in a separate process with the portable scanner upgrade suite.
  Core runs parallel workers. DOM runs serially with its preload. Each pass uses
  isolation. Linux CI adds Expect, interactive tests and the CLI bundle.
- `bun run test:platform` and `quality:plan:platform` select the OS-sensitive
  files. CI sizes the worker pool per host. Windows symlink checks and compiled
  binary tests keep their own invocations.
- `bun run test:focused ./tests/unit/quality-reports.test.ts` accepts Bun filters.
  For project-native discovery use `bun test`. For authorized evidence use
  [Code Quality](../guides/CLI-INSTRUCTIONS.md#code-quality) with a file or profile.
- [Scanner qualification](../../scripts/architecture/scanner-tests.ts) selects
  affected packages, shared suites and filtered native cases. A complete Linux
  x64 selection runs all plugin suites. Paired CI assigns upgrades to the full
  job exactly once. Standalone and release qualification include them.
  Package builds, language-native checks and fresh checkout smoke tests remain
  independent of the Bun profile.
- Tooling uses Node's test runner. [Discovery tests](../../scripts/ci/tests/test-profiles.test.cjs)
  compare the combined file lists against Git so an omitted or duplicated suite fails.

## Local quality dashboard

Open **Code Quality** in the local Browser for the selected repository. The static
reviewer does not publish private results. Collect a real observation in a trusted
checkout, then inspect it without starting a provider.

```sh
devkit quality test --allow-execution --file tests/unit/quality-reports.test.ts --coverage --persist --json
devkit quality query --filters '{"group":"file","sort":"missed","direction":"desc","limit":"20"}' --json
devkit quality query --filters '{"view":"tests","state":"failed"}' --json
devkit quality coverage --test-history --history list --json
```

Use a project test path in place of this DevKit example. Omit `--coverage` for
test-only history. Executed quality profiles also record test observations.
The [shared read service](../../src/features/code-quality/services/dashboard.ts)
returns schema version 1 to the CLI, local project GET route `/api/quality` and
MCP `quality_query`. Pass string filters in the CLI filters object, URL query or
MCP JSON string. Use the usual exact repository grant. Reads use saved artifacts,
local files and local Git objects. Provider availability is passive. A pin or a
historical tool version cannot establish that a current installation works.

- Select `branch`, `revision`, `profile`, `provider` or `days`. Pin a coverage
  `snapshot` and optional `baseline` from history, or a test `run`.
- In `coverage` choose a `metric` and group by tree, file, module, package or
  component. Filter with `path`, `search`, `state`, `package`, `component` or
  `module`. The repository trend and metric cards give context. Table subtotals and the Sunburst, Grid and Icicle views count each file once, even when owners overlap. Charts show up to six levels and 160 nodes per selection, with up to 16 roots and eight children per branch. Drill into a folder for more detail. File suggestions use the same snapshot and filters. Select with the arrow keys and Enter. Unmeasured units have no percentage. Partial line status requires known
  branch detail. Select a `file` and one-based `line` for a source window.
  Only matching content digests qualify. Missing objects, binary data, unsafe
  paths and sources above 1 MiB can leave the source unavailable.
- In `changes`, the Browser requests `group=findings` to page files, including
  changed files without findings. Search by path or finding kind and sort by
  `path`, `count` or `lost`. In this mode `offset` pages files in `filePage`.
  Set `path` to expand a file on that page and `findingOffset` to page its
  findings independently. Both pages respect `limit`. Omit the group for the
  original flat finding and Git change pages. Missing comparisons show a dash,
  while zero means the comparison found no losses.
- Use `changes` for Git correspondence and gaps, `gates` for historical evaluation
  under current policy, and `providers` or `configuration` to inspect requirements
  and effective settings. Historical decisions cannot satisfy a current gate.
- Use `tests` with `suite`, `case`, `search` or `state`. The default order is slowest
  first. Pass rate divides passed by passed plus failed for complete runs. Raw
  logs and exception messages stay outside test history. Treat test names as
  metadata and keep secrets out of names. JUnit, Go and Vitest can supply individual
  cases. Summary-only observations never invent cases or attempt outcomes.

The [versioned test model](../../src/features/code-quality/domain/test-results.ts)
uses its own owner-private collection with the same immutable manifests, integrity
checks and [retention controls](#private-coverage-history) as coverage. Add
`--test-history` to history maintenance commands to target that collection.
Incomplete and failing runs remain observations. A retained reference identifies
the original evidence and does not grant access or guarantee reuse.

[Case history](../../src/features/code-quality/domain/test-analytics.ts) matches
provider, package, suite, parameterized name and occurrence. It excludes duplicate
names, opaque retries, incomplete or truncated reports and different environment
or selection fingerprints. A new failure after a pass indicates a regression.
Recurrence requires an eligible current case and at least two failures in the
comparable window, including the current result when it failed. Earlier failure
counts can remain visible for an ineligible run. Duplicate names receive no
case history. A flaky signal needs at least three comparable
clean observations at the same revision including a pass and a failure. This
is a signal for investigation, never a waiver for a failed check.

Use `offset` and `limit` (1–60) for result windows and `historyOffset` for older
history pages. Each page considers up to 40 manifests. Trends use up to 12
coverage snapshots or 40 test runs within a 96 MiB history read budget. Counts
for individual cases cover at most 10,000 cases per run. Results above 512 KiB
are rejected. Narrow the query or reduce its limit. Missing or incompatible
observations cannot establish a trend. Coverage trend points use the same
compatibility rules as coverage analysis and also match provider, version,
platform and package root. Each side of the selected snapshot must follow
one Git lineage. Repeated measurements at the same revision are allowed.
A gap has `percent: null` and a `reason`. Its hit and tracked counts remain
available if the snapshot measured the metric.

The Coverage Explorer pages its own rows with offsets up to 1,000,000.
Flat Changes queries page analysis findings directly and retain the analysis
offset limit of 10,000.

## Native toolchains

Choose a package with `--package-root` relative to the authorized repository.
Run `quality inspect --json` to see candidates and prerequisites. This reads local
markers and paths only. A matching manifest does not prove that tools work.
An explicit provider takes priority over package policy, then unambiguous
discovery. Pick a provider when both a Bun lock and Node pin exist, or when
multiple exporters match. DevKit pins its own Bun choice in [quality.json](../../devkit/quality.json).

```sh
devkit quality plan test coverage --package-root packages/api --provider node --json
devkit quality inspect --package-root packages/api --provider node --coverage --allow-execution --json
devkit quality run test coverage --package-root packages/api --provider node --allow-execution --json
```

Only authorize trusted packages. The second command runs version probes, the
third runs the selected toolchain. These commands grant local execution, including
project configuration, dependencies and test scripts. DevKit uses installed
tools and cached prerequisites. It does not provision missing software. Native
code can write caches or access the network with your permissions. Isolate
untrusted code separately. Use the real executable on PATH, with no shell wrappers
requiring `.bat` or `.cmd`. Package-local entries must resolve inside the package.

### Compatibility and qualification

Ranges below describe selection and probe constraints. PASS records a real
Windows x64 run for the stated fixture and version in DEV-78. NOT_RUN means
only contract checks were available locally. All Linux and macOS native results
for this change are NOT_RUN. Use the [offline contracts](../../tests/unit/quality-toolchains.test.ts),
[Node integration](../../tests/integration/quality-native.test.ts) and
[Go qualification](../../scripts/ci/qualify-native-go.ts) to reproduce results.
Metrics depend on the counters actually reported. See [reader contracts](#coverage-reader-contracts).

| Provider | Installed tools and package requirements | Native execution and measurement | Windows x64 |
| --- | --- | --- | --- |
| [test](https://bun.com/docs/test/code-coverage) | Bun, existing file or repository profile | Bun test, JUnit and LCOV lines per pass | PASS 1.5.0 |
| [node](https://nodejs.org/api/test.html) | Node 22–26 with built-in coverage reporter, numeric .node-version or .nvmrc when present | node:test TAP and V8 LCOV lines, file or package | PASS 26.15.1 |
| [vitest-v8](https://vitest.dev/guide/coverage.html) | Node 22–26, local Vitest 3–4 and matching @vitest/coverage-v8 | Vitest run, JSON results and Istanbul statements, functions and branches | NOT_RUN |
| vitest-istanbul | Same versions, matching @vitest/coverage-istanbul | Same output via Istanbul instrumentation | NOT_RUN |
| [cargo-llvm-cov](https://github.com/taiki-e/cargo-llvm-cov) | 0.x, Cargo 1, Cargo.lock, cached crates and matching llvm-tools-preview | Frozen package tests, LCOV lines | NOT_RUN |
| [clang](https://clang.llvm.org/docs/SourceBasedCodeCoverage.html) | Clang 14–23, matching llvm-profdata and llvm-cov on PATH | Compile one self-contained TAP test with --file, run, merge and export LCOV lines. Includes Objective-C and Objective-C++ where supported | NOT_RUN |
| [gcc](https://gcovr.com/en/stable/output/lcov.html) | GCC 10–16, matching gcov and gcovr 8 | Compile one C/C++ TAP file, run and export LCOV lines | NOT_RUN |
| [coverage-py](https://coverage.readthedocs.io/en/latest/commands/cmd_json.html) | Python 3 and coverage.py 7, prefer local .venv or venv | unittest then coverage JSON lines and available branches | NOT_RUN |
| [pytest-cov](https://pytest-cov.readthedocs.io/en/latest/reporting.html) | Python 3, pytest, pytest-cov 5–7 and coverage.py 7 | pytest terminal totals and coverage JSON | NOT_RUN |
| [go](https://pkg.go.dev/cmd/go) | Go 1.20+, cached go.mod package | go test in module root with JSON events, count profile, statements and blocks | PASS 1.26.2 |
| [maven-jacoco](https://www.jacoco.org/jacoco/trunk/doc/report-mojo.html) | Maven 3–4, Java 11–29, cached JaCoCo | Offline test and jacoco:report, XML lines and branches | NOT_RUN |
| [gradle-jacoco](https://docs.gradle.org/current/userguide/jacoco_plugin.html) | Gradle 8–9, Java 11–29, cached JaCoCo | Offline test and jacocoTestReport, same XML | NOT_RUN |
| [dotnet](https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-code-coverage) | .NET SDK 8–10, one restored and built C# VSTest target, coverlet.collector | No restore or build, one Cobertura attachment with lines and branch counters | NOT_RUN |
| [swiftpm](https://github.com/swiftlang/swift-package-manager/blob/main/Sources/Commands/SwiftTestCommand.swift) | Swift 5–6, dependency-free Package.swift and XCTest | SwiftPM scratch build and test, one LLVM JSON report. Summary counts cannot supply line coordinates | NOT_RUN |
| [dart](https://pub.dev/packages/coverage) | Dart 3, resolved test and coverage packages | JSON test events then format_coverage to LCOV lines | NOT_RUN |
| [flutter](https://github.com/flutter/flutter/blob/master/packages/flutter_tools/lib/src/commands/test.dart) | Cached SDK with Dart 3, flutter_test and package_config.json | SDK snapshot, no pub, JSON events and LCOV lines | NOT_RUN |
| [phpunit](https://docs.phpunit.de/en/12.5/code-coverage.html) | PHP 8, local PHPUnit 10–13, Xdebug or PCOV | PHPUnit totals and Cobertura lines | NOT_RUN |
| [simplecov](https://github.com/fortissimo1997/simplecov-lcov) | Ruby 3–4, Bundler, locked SimpleCov and simplecov-lcov | Minitest --file, configure LCOV lines at DEVKIT_COVERAGE_FILE and use COVERAGE_DIR | NOT_RUN |

Both JVM builds must direct build outputs to `DEVKIT_BUILD_DIR`, write XML
to `DEVKIT_COVERAGE_FILE` and print a single aggregate summary such as
`Tests run: 4, Failures: 0, Errors: 0, Skipped: 1`. Use standard
`src/main/java` or `src/main/kotlin` roots. Select compatible JDK, build tool
and plugin versions within these ranges. Unsupported layouts, missing summaries,
zero executed tests and missing or ambiguous artifacts cannot verify coverage.

### Mixed package profile

In the repository's `devkit/quality.json`, for example,

```json
{
  "profiles": {
    "mixed": {
      "checks": [
        { "id": "api", "provider": "node", "packageRoot": "packages/api", "capabilities": ["test"], "coverage": true },
        { "id": "worker", "provider": "go", "packageRoot": "packages/worker", "capabilities": ["test"], "coverage": true, "required": false }
      ]
    }
  }
}
```

Inspect with `devkit quality plan --quality-profile mixed --json`, then run
`devkit quality run --quality-profile mixed --allow-execution --json`.
An unavailable optional job retains its own diagnostic. Equivalent requests
share execution and keep separate gate results. Only disjoint, independent
jobs can overlap. Test completion is checked separately from export. A bad
report cannot validate a measurement even when tests passed. Go statements
cannot satisfy a line gate. Private run folders isolate collector output.
Native component probes, executable hashes, plans and selected inputs bind
observations to a run. Installed package caches and plugins are not exhaustively
fingerprinted, so the additional toolchains carry `native-toolchain` and cannot
supply reusable evidence. The execution time breakdown includes native step
durations and `execution.collectionMs` for report reading and validation.

## Read a coverage artifact

To collect from one pass through the suite, choose a fresh output directory
outside the checkout with an existing parent.

```sh
bun run test --coverage-dir=../devkit-coverage
```

The same option works with `test:platform`. Full CI retains the per-pass
`junit.xml` and `lcov.info`, terminal logs and separate JUnit uploads.
[The exporter](../../scripts/ci/profile-coverage.ts) records the Git revision
and worktree fingerprint, Bun version, plan digest, selected files, results
and LCOV digests in `summary.json`. Failures, inconsistent totals, unresolved
in-project identities and revision drift prevent publication of the root
`lcov.info`. Inspect the native reports even when no aggregate exists.

The [repository policy](../../devkit/quality.json) names Core, Architecture,
scanner and tooling directories and the extensionless completion. The local CLI
and CI exporter consume the same policy and Bun provider language support.
[The inventory](../../src/features/code-quality/domain/inventory.ts) starts
with Git's tracked and non-ignored untracked paths, excluding worktree deletions.
It selects JavaScript and TypeScript candidates plus known native workers,
shell scripts and completions. It excludes tests, fixtures, declarations,
generated output, dependencies and vendored trees. Bun cannot measure native
workers, shell or code executing in a different process. A missing record for
a supported source, an empty line set or an incompatible line set leaves it
unmeasured. An uncovered source has reported lines but no hits. Measured
sources have one or more hits. Only recorded lines enter the denominator.

The derived file contains sorted repository paths and one boolean hit per
executable line. A hit in any compatible pass counts once. It has no synthetic
lines, branch estimates or function counts. See `incompatible` for files whose
line sets differed and each pass's `excluded` for external fixture modules.
Use native LCOV for original counts. Do not combine separate runs.

## Multi-source collection

The opt-in `full-coverage` quality profile collects the same three native
passes with coverage. Existing profiles retain their costs. Use the
[CLI campaign format](../guides/CLI-INSTRUCTIONS.md#import-a-coverage-campaign)
to inspect other package reports offline.

Linux x64 scanner qualification records selected packages, the full pass
plan, working directory, checked revisions and native JUnit and LCOV digests.
The scanner manifest starts unverified. The validator checks the actual suites,
streams LCOV records and attributes only tracked plugin sources under the
package root. Temporary bundles and shared parent modules cannot supply scanner
hits. Qualification can be full, affected or skipped. Name-filtered checks,
native workers, standalone subprocesses and compiled executables keep independent
test evidence. Windows and macOS platform results stay separate.

[Tooling collection](../../scripts/ci/tooling-coverage.ts) runs Node's native
test glob once with V8 coverage, console output, per-file completion events and
LCOV. The validator matches the actual files and outcomes with discovery.
V8 owns tooling in the published aggregate. Core and Architecture use Bun.
Bun can also measure scanner code directly in the root suites.

### Measurement compatibility

[Campaign aggregation](../../src/features/code-quality/domain/campaign.ts)
requires matching source bytes, instrumentation and unit identities for overlaps.
It retains the maximum observed count per unit and projects hits to binary LCOV.
A branch never evaluated stays distinct from zero hits in native records.
Function totals without names cannot be merged across passes. Branch and
function totals identify how many files supplied the metric. Inspect raw
reports for details. Measured percentages do not describe unmeasured files.

Inventory uses Git paths, policy language overrides, filename conventions and
extensions. The deepest package boundary wins, including package manifests,
Cargo, Go, Python and JVM build roots. Repository keys use the registry and
repository ID in external storage and directory identity for an independent
checkout. Owner authorization and checkout revision are checked separately.
A different clone needs a fresh binding. Case, spelling and distinct paths
remain significant even for equal contents.

By default provider, version, platform and report dialect identify the
instrumentation. Set e.g. `"instrumentation":{"lines":"app-v2"}` on each
report origin only when the producer establishes the same line semantics.
This opts just that dimension into comparison across formats or platforms.
Units still require matching coordinates, source version, exclusions, line
semantics and checksums. Keep separate scopes for shards and retries.
Exact repeats do not add units. Imported artifacts cannot fill another
scope by replay. Validated native JUnit executions can produce identical LCOV.

Inspect `completeness` for missing artifacts, scope observations and missing
measurements, `metrics` for dimensional subtotals and `conflicts` for affected
origins. Provider and platform slices overlap and must not be summed.
A branch conflict leaves compatible lines visible but blocks LCOV publication.
Use `--details` for source identities, mapping decisions, rejected observations
and excluded paths. Unresolved paths, stale digests and invalid reports fail
before aggregation. Imported evidence is never reusable.

## Coverage reader contracts

[Registry](../../src/features/code-quality/domain/coverage-readers.ts) entries
declare the header test, report versions, supported metrics and parser.
[Model v1](../../src/features/code-quality/domain/readers/model.ts) keeps the
manifest schema, report dialect and producer version separate. Extend the
registry with a pure reader and [producer tests](../../tests/fixtures/native-reports/README.md).
Readers share a bounded JSON or XML parser where applicable. They never open
paths from a report. XML declarations do not enable resource loading.

| Identifier | Supported report profile | Measurement and limits |
| --- | --- | --- |
| `lcov` | tracefile with SF or KF, optional TN and VER | DA counts and checksums, BRDA with null for unevaluated branches, FN/FNDA ranges or contiguous FNL/FNA groups, matching found/hit pairs and anonymous totals. No MC/DC. |
| `cobertura` | 04 class lines, one source root | Line counts and condition fractions, missing targets and condition percentages. Overlapping method lines do not enter totals. |
| `istanbul` | file-map with s, f and b maps | Statement, function and branch arm counts with zero-based UTF-16 columns. Line count is the largest statement count starting on that line. Requires complete locations. No truthiness extension. |
| `coverage.py` | JSON meta.format 2 or 3 | Executed, missing and excluded lines, directed arcs including negative exits. Boolean observations carry no invocation count. File-level results exclude overlapping class and function views. |
| `jacoco` | flat Report 1.1 XML | Source and method counters, instructions, branches, complexity and classes. A line is covered if at least one instruction ran. Requires debug source associations. |
| `go` | profile with set, count or atomic mode | Block ranges and native counts, statement totals weighted by NumStmt. No per-line attribution. |
| `llvm` | JSON export 2.0.0, 2.0.1, 3.0.0 or 3.1.0 | One data object. Segments, code, skipped and gap regions, branch outcomes, single-file functions and summaries. No expansion tables, nonempty MC/DC or inferred line identities. |

A measured zero is distinct from an absent metric. Source exclusions and
unmeasured line sets remain visible. Go and LLVM columns are one-based byte
offsets. Source validation checks positions against the bound file. For
overlapping reports the aggregator retains per-scope observations, merges
compatible keyed counts by maximum, and refuses ambiguous event or aggregate
overlap. Unsupported schemas, unsafe XML, duplicate JSON keys, invalid
counts and exhausted budgets block import. JSON nesting is limited to 64,
XML to 32. Repeated identifier expansion shares a campaign budget.
[CLI import and limits](../guides/CLI-INSTRUCTIONS.md#import-a-coverage-campaign)
also apply to automatic selection. A declared report scope can be complete
without a line metric. Native CI still requires line measurements.

## Private coverage history

Use the selected DevKit owner. Add `--persist` to an authorized native coverage
run, a manifest import or a workspace rollup. Ordinary collection and native CI
do not require a history store. Managed quality profiles automatically link
verified coverage to the compact `quality:v1:` record used by Task, Specification,
baseline and Continuity checks. Earlier records without a snapshot remain valid
under their original rules.

```sh
devkit quality test --coverage --file tests/unit/quality-reports.test.ts --allow-execution --persist --json
devkit quality coverage --manifest coverage/import.json --persist --json
devkit quality coverage --history list --limit 10 --offset 0 --json
devkit quality coverage --history inspect --snapshot "$id" --json
devkit quality coverage --history export --snapshot "$id" --scope test
devkit quality coverage --history usage
devkit quality coverage --history verify
devkit quality coverage --history rebuild
devkit quality coverage --history pin --snapshot "$id"
devkit quality coverage --history cleanup --max-days 90 --max-count 50 --max-bytes 67108864
```

Set `id` to the returned `coverage:v1:<sha256>`. List newest first (25 by
default, 100 maximum) with optional `--campaign`, `--repository`, `--revision`,
`--scope`, `--provider`, `--profile` and `--reference quality:v1:…` filters.
List reads metadata. Inspect verifies the snapshot and its artifacts without
replaying the checkout. Export defaults to normalized JSON. Use `--lcov`
for a complete binary-line projection or `--scope` for retained native bytes.
All seven readers retain normalized measurements and producer digests.
Only validated LCOV or Go text containing known relative paths and simple
counter records is eligible for byte-preserving export. Opaque reports,
source maps, source text and diagnostic streams are excluded. Producer
labels and path mappings with private details use digests. See `omittedReports`.
Rollups retain child identities, revisions, provenance hashes and totals only.

The [store](../../src/features/code-quality/services/coverage-store.ts) uses
`continuity/coverage-<owner>/` in the external owner's data directory or the
private `~/.devkit-continuity/` base for local projects. Source relocation
within an external binding keeps history, while fresh evidence must still
pass the current binding, revision, inputs and reuse checks. A snapshot is
always historical, even when the original run was verified. Imported,
partial or failed observations cannot satisfy a gate by being saved.

Each publication creates an immutable SHA-256 manifest after verifying its
owner-local content-addressed blobs. A failed run can leave unreferenced
blobs. Missing or stale indexes fall back to manifests. Use `verify` for a full
audit and `rebuild` to finish interrupted hard-link publication and regenerate
the index. Damaged referenced bytes block cleanup. Restore those exact
bytes from a trusted backup. Rebuilding cannot recreate missing measurements.

The [limits and retention policy](../../src/features/code-quality/domain/history.ts)
bound history to 512 MiB of manifests and blobs, 8,192 entries, 64 MiB per
object, 64 KiB per manifest and a separate 16 MiB index. Nothing expires
automatically. Pin manual references explicitly and use `unpin` to release them.
Managed snapshots stay protected even if receipt publication was interrupted.
Cleanup previews orphaned objects, unprotected snapshots and reclaimable bytes.
Without limits only orphans qualify. Repeat with `--apply` to recalculate
under the owner lock and delete. Shared blobs survive until the last retained
reference is gone. An impossible count or byte budget fails before deletion.

## Offline coverage analytics

Use a single repository owner with [saved observations](#private-coverage-history).
These queries read the canonical union and verify stored objects. They do not
run tools from your project, fetch Git history, update the index, certify a
gate or turn an observation into reusable evidence.

```sh
devkit quality coverage --history analyze --group-by module --json
devkit quality coverage --history compare --snapshot "$candidate" --baseline "$previous" --details
devkit quality coverage --history patch --revision "$head" --base-revision "$base" --merge-base
devkit quality coverage --history gaps --reference "$evidence" --ownership --limit 10
devkit quality coverage --history trend --metric branches --group-by package --json
```

- Select a `coverage:v1:` snapshot, a `quality:v1:` evidence reference linked
  to a snapshot, or the newest matching observation. Use full Git object IDs
  for revisions. Campaign, repository, profile, provider and scope filters
  select observations containing that producer or pass. Totals always use
  the campaign union, so overlapping passes contribute once.
- Compare or inspect gaps with either reference type as `--baseline`, or use
  `--base-revision` for the latest matching observation at that commit.
  Without a base DevKit checks up to 12 previous observations in store order
  for a compatible ancestor or repeat with comparable units. Check `selection`,
  `lineage`, `skipped`, snapshot IDs and execution IDs before interpreting a
  trend. A trend page walks backwards from the candidate, comparing each
  eligible point to the last compatible point. Repeats retain distinct
  executions. Incompatible points and insufficient history remain visible.
- Patch requires an explicit base. Use `--merge-base` for the unique common
  ancestor. Missing history, divergent direct comparisons, ambiguous moves,
  binary changes and unknown measurements cannot establish a passing
  percentage. Candidate patch totals can stand alone without an older
  observation. Check `removedUnitsAvailable` before interpreting removed
  counts. Git uses zero-context hunks, 50% rename similarity and a 512
  rename limit. A pure rename adds no executable units. Modified units
  contribute to the patch and their old counterparts to removals.
- Choose `lines` (default), `branches`, `functions` or `statements`. Group
  by `repository` (default), `package`, `module`, `directory` or `file`.
  `--path` matches a path or subtree on the candidate side, or the old
  path for a deletion. A module is the inventory's configured grouping.
  Native weights determine hit and executable totals. Percentages use those
  totals, never a mean of file percentages. Missing units have no percentage.
- JSON schema version 1 separates the candidate summary, baseline, groups,
  patch, findings and trend. Compare denominator changes and percentage
  points alongside lost, recovered, persistent and newly uncovered units.
  A gain elsewhere cannot cancel a loss. Changed instrumentation, scope,
  configuration, mappings or availability may prevent attribution.
  Summary-only counters and older redacted identities without coordinates
  cannot locate a changed line. Imports describe reported results only.
- Findings prioritize changed gaps, losses, newly unmeasured sources and
  persistent gaps. `--ownership` asks the saved Architecture model for file
  owners and authored outgoing dependencies only at a matching clean HEAD.
  This context suggests areas to investigate and proves no test relationship.
- `--limit` defaults to 20 (maximum 100), `--offset` to zero (maximum 10,000).
  They page groups and findings, or historical observations for trends
  (at most 12 per page). `--details` includes up to 100 units or hunks per
  listed file. Analysis bounds stored reads to 128 MiB per query and Git
  output to 16 MiB per command with a 30-second Git comparison window.

See the [unit model](../../src/features/code-quality/domain/analytics.ts),
[comparison](../../src/features/code-quality/domain/comparison.ts) and
[historical selection](../../src/features/code-quality/services/analyze-history.ts).

## Native coverage gates and reports

Use `devkit quality plan --quality-profile <name> --json` to inspect the
selected checks, named policy and effective gates before executing a profile.
[Configuration](../../devkit/quality.json) belongs to the selected project.
For coverage checks, [policy resolution](../../src/features/code-quality/domain/policy.ts)
adds `coverageGates.project`, `coverageGates.repository`, entries from
`coverageGates.modules` by sorted module name, then `profiles.<name>.gates`.
Each array has distinct IDs. Layer-qualified IDs preserve every inherited
condition and the existing named policy. An advisory profile entry cannot
cancel a blocking project rule. Profiles without coverage need no coverage
run unless they explicitly require one.

```json
{
  "coverageGates": {
    "project": [{ "id": "inventory", "kind": "measurement", "threshold": 85 }],
    "repository": [{ "id": "core", "kind": "scope", "target": "core" }],
    "modules": {
      "core": [{ "id": "changes", "kind": "patch", "metric": "lines", "threshold": 90, "severity": "info" }]
    }
  }
}
```

These numbers are illustrative. DevKit's `full-coverage` retains complete
reports and the architecture, core and DOM scopes. Its 100% changed-line
target and zero comparable lost lines are both informational.

- `coverage` tests covered units over measured units. `measurement` tests
  measured files over eligible files. `patch` tests changed executable units.
  These are minimum percentages, evaluated before display rounding.
- `losses` sets a maximum integer count of previously covered comparable
  units that lost coverage. Added, removed and reclassified units appear
  independently. All four kinds support `lines` (default), `branches`,
  `functions` and `statements` when available.
- `source` requires a measured relative path as `target`. Campaign-wide
  `scope` requires a producer scope as `target` and `complete` requires a
  complete campaign. The default severity is `blocking`.
- A failed, unavailable or incomparable blocking condition blocks the
  verdict. An empty or non-executable patch is not applicable. Unresolved
  mappings cannot count as an empty patch. Informational conditions stay
  visible. Verification describes the measurements separately from the verdict.

```sh
devkit quality coverage --history report --reference quality:v1:<digest> --json
devkit quality coverage --history report --reference quality:v1:<digest> --baseline coverage:v1:<digest> --report-format html
devkit quality coverage --history report --snapshot coverage:v1:<digest> --details
```

Replace placeholders before running. Use a current, reusable coverage
reference from the matching quality profile for a standalone verdict.
A snapshot alone gives historical diagnostics. The command returns 0 for
a passed report and 1 for blocked or invalid input. It defaults to Markdown.
Select one of `json`, `html`, `markdown` or `lcov` with `--report-format`.
LCOV carries verified line measurements only. Use the versioned JSON for
condition IDs, evidence, denominators, available metrics and limitations.
The renderer limits findings to five per metric or 100 with `--details`.
Reports identify the observation, revision, effective policy digest and
comparison. Reevaluate after policy or baseline changes. A report ID
alone cannot prove that a Task's required checks still pass.

Use the [offline comparison](#offline-coverage-analytics) selection rules.
Reports skip repeated revisions during automatic ancestor selection.
An explicit `--base-revision` permits patch analysis without old coverage.
Loss detection needs a compatible baseline. A snapshot cannot be its own
baseline. Missing history and changed measurement inputs remain visible.

## Native coverage on GitHub Actions

The [CI workflow](../../.github/workflows/ci.yml) waits for the test and
build matrices. The read-only [validator](../../scripts/ci/validate-coverage.ts)
reconstructs the current run's full profile from native reports, verifies
the tested Git SHA, selection, digests and inventory, then includes the
tooling and selected scanner measurements. It retains `coverage-verified-<sha>`
with the combined summary, normalized units and one authoritative line report.
An empty required scope, stale artifact or incompatible production overlap blocks
verification. A selected subset does not imply full scanner qualification.

A read-only job without a checkout selects a successful main push at the
exact base SHA. The [report producer](../../scripts/ci/coverage-reports.ts)
checks the run and attempt, owner, artifact hashes and revision. For a PR
merge commit it checks the base and head parents and measures the tested
merge against the base. A head checkout uses the merge base. Missing
history or a missing exact artifact cannot substitute another revision.

Download `report.json`, `report.md` or self-contained `report.html` alongside
`summary.json`, `units.json`, `lcov.info` and their `handoff.json` digest index.
Blocked gates retain a separate `coverage-diagnostic-<sha>` bundle. Invalid
producer inputs fail validation before publication. Inspect producer logs
and the Actions summary in that case. A separate job without a checkout
updates one bot comment for the current same-repository PR head and base.
Forks and restricted tokens use the summary and artifacts.

### Codecov publication

After native verification succeeds on a push to `NguyenHien-8/devkit` on
`main`, a separate job checks the downloaded campaign owner, revision,
completeness and SHA-256 digest, then uploads only the aggregate `lcov.info`
to [Codecov](https://app.codecov.io/gh/NguyenHien-8/devkit). Only this job
requests an OIDC token. No upload secret or local Codecov setup is needed.
Pull requests and forks keep native validation without this publication job.

The [badge](../../README.md) shows the latest published main-branch line
coverage. Use the matching Actions artifact for file eligibility, omitted
measurements and native counters. A failed handoff check blocks upload.
A Codecov upload failure emits a warning and may leave the badge stale.
[Hosted status](../../codecov.yml) is informational.

The shared [artifact reader](../../src/features/code-quality/services/artifact.ts)
checks file identity and size before and after reading. Native invocations
resolve the system temporary base before creating a private report directory.
For rejected reports inspect `raw.reportDiagnostics` for the operation and
reason. Terminal output and test counts remain available independently.
