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

Linux x64 scanner CI retains native JUnit and LCOV from the unfiltered package
pass when selected. Its manifest records the plugin working directory, command
inputs, completion and before/after revisions. Plugin paths can refer to
temporary builds or parent packages. These reports remain unverified and
separate from the root aggregate. Filtered native cases and release jobs keep
their original reporting. CI artifacts do not grant CLI evidence reuse.

## Codecov on GitHub Actions

After the test matrix succeeds, pushes to `main` and same-repository pull
requests publish one [Codecov report](https://app.codecov.io/gh/NguyenHien-8/devkit).
The [CI workflow](../../.github/workflows/ci.yml) downloads the current run's
`coverage-full-<sha>` artifact. It checks the clean test revision (the merge
commit for pull requests), all three passes and the aggregate SHA-256 before
uploading only the root `lcov.info`. It never reruns tests for Codecov.
The Actions summary lists unmeasured and unsupported files outside the percentage.
Raw scanner and individual pass reports stay in Actions.

Enable the repository in the Codecov GitHub App for status checks and PR comments.
Only the upload job requests GitHub OIDC. No repository upload secret is needed.
Fork and Dependabot pull requests retain local artifacts without this job.
[Project and patch statuses](../../codecov.yml) are informational. Invalid
artifacts fail validation. A service upload error produces a warning and leaves
the artifact available for diagnosis. Compare the job summary and Codecov for
the same revision before interpreting a change in measured lines.
