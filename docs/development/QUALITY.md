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

[Campaign aggregation](../../src/features/code-quality/domain/campaign.ts)
requires matching source bytes, instrumentation and unit identities for overlaps.
It retains the maximum observed count per unit and projects hits to binary LCOV.
A branch never evaluated stays distinct from zero hits in native records.
Function totals without names cannot be merged across passes. Branch and
function totals identify how many files supplied the metric. Inspect raw
reports for details. Measured percentages do not describe unmeasured files.

## Codecov on GitHub Actions

The [CI workflow](../../.github/workflows/ci.yml) waits for the test and
build matrices. The read-only [validator](../../scripts/ci/validate-coverage.ts)
reconstructs the current run's full profile from native reports, verifies
the tested Git SHA, selection, digests and inventory, then includes the
tooling and selected scanner measurements. It retains `coverage-verified-<sha>`
with the combined summary, normalized units and one authoritative line report.
An empty required scope, stale artifact or incompatible production overlap blocks
publication. A selected subset does not imply full scanner qualification.

Eligible pushes and same-repository pull requests send only that verified
`lcov.info` to [Codecov](https://app.codecov.io/gh/NguyenHien-8/devkit).
[Components](../../codecov.yml) group paths without duplicate uploads.
Hosted patch denominators and path filters may differ from the local executable
line intersection. Compare the same tested revision. No tests run for upload.

Enable the repository in the Codecov GitHub App for status checks and PR comments.
Only the upload job requests GitHub OIDC. No repository upload secret is needed.
Fork and Dependabot pull requests retain local artifacts without this job.
[Project and patch statuses](../../codecov.yml) are informational. Invalid
artifacts fail validation. A service upload error produces a warning and leaves
the artifact available for diagnosis. Compare the job summary and Codecov for
the same revision before interpreting a change in measured lines.
