# DevKit technical standards

Use the section for the boundary being changed. [Development](DEVELOPMENT.md) owns installation,
platform commands and publishing procedures. See [verification](rules/verification.md) for check selection
and [builds and reuse](rules/verification.md#builds-and-reuse) for existing evidence.

For a change, choose references by the affected consumer. Check pinned versions against
the tools actually used. Distinguish installed dependencies and generated outputs
from declarations in manifests. Use [Task lookup](../../CONTRIBUTING.md#working-with-tasks)
for records and the [planning model](../../MANIFESTO.md#collaborative-planning) for intent.

## Source and tooling

| Concern | Standard and reference |
| --- | --- |
| Placement | Follow the [feature map](DEVELOPMENT.md#finding-the-owner-of-a-change). For example, trace [edit](../../src/features/tasks/cli/edit.ts) through [Core](../../src/app/devkit.ts) to [task update](../../src/features/tasks/services/task-update.ts). Mirror existing feature subdivisions only when needed. |
| Naming | Match neighboring modules. Use descriptive kebab-case services, PascalCase component files and `use…` hooks. Keep tests in the corresponding [test category](DEVELOPMENT.md#test-layout) with the suite's discovery suffix. |
| TypeScript | Follow [strict bundler settings](../../tsconfig.json), including unchecked indexed access. Guard missing entries, import types with `import type`, use explicit local extensions and preserve module boundaries. Engine packages have their own checks. |
| Bun | Use the pinned [toolchain](DEVELOPMENT.md#local-development) and [scripts](../../package.json). Keep runtime imports compatible with standalone compilation. Check [Biome overrides](../../biome.json) before formatting. Source defaults are tabs and double quotes. |
| React | Follow the [shell](../../src/app/web/App.tsx) and [connection hook](../../src/app/web/hooks/useBrowserConnection.ts). Derive views from scoped state. Tie effects and disposal to the active selection. Keep keyboard access, visible focus and theme preferences through reloads. |

## Code Quality

Use the [Code Quality service](../../src/features/code-quality/services/application.ts)
for inspection, plans, execution and checkpoint input comparison. To add a tool,
implement the [provider contract](../../src/features/code-quality/domain/provider.ts),
register it in the [built-in list](../../src/features/code-quality/services/selection.ts)
and exercise [isolated fixtures](../../tests/integration/quality-providers.test.ts).
Declare requirements, capabilities and languages, fixed arguments, any co-produced
capabilities, version checks, inputs, limitations and native parsing. Discovery is
passive. Keep authority, supervision and evidence validation in the shared services.
[Profile planning](../../src/features/code-quality/services/plan.ts) combines
compatible invocations. Declare independent package execution only when the
provider can safely run concurrently across disjoint roots. [Policies](../../src/features/code-quality/domain/policy.ts)
evaluate observations independently of execution. Use the [application service](../../src/features/code-quality/services/application.ts)
for profile status and the [Task binding](../../src/features/planning/services/quality.ts)
to validate requirements. Consumers must not infer freshness from a receipt ID.
Extend [format readers](../../src/features/code-quality/domain/coverage-readers.ts) independently of native invocation. Keep identity and counter merging in [campaign aggregation](../../src/features/code-quality/domain/campaign.ts).
Reuse [report collection](../../src/features/code-quality/services/collect.ts) for
[Bun passes](../../src/features/code-quality/services/bun-collect.ts) and
[supervised native steps](../../src/features/code-quality/services/native-collect.ts).
Document prerequisites and actual qualification in the [provider matrix](QUALITY.md#compatibility-and-qualification).
Never supply project-defined command strings to the registry.
See the [execution and evidence contract](../guides/CLI-INSTRUCTIONS.md#code-quality).
For DevKit itself, substitute `bun src/app/cli.ts` for `devkit` in those examples.
[Repository profiles](../../package.json) use the [CI runner](../../scripts/ci/run-ci-tests.ts)
to plan `full` and `platform`. Match the CI environment when comparing results, including
the bundled CLI and `RUN_INTERACTIVE_TUI_TESTS=1` with Expect on the full Linux job.
Compare native exit codes, diagnostics and test counts on unchanged inputs. Request
`--coverage` and compare LCOV only when required by the task or gate.
See [test preparation](../../scripts/ci/prepare-tests.sh) for independent gates and
[quality checks and coverage](QUALITY.md) for source ownership and artifact validation.

### Inspect a quality report

For an authorized check, capture the full JSON once in a private location outside the
checkout and project data. Give the agent the filtered result first. Read only the
relevant failed invocation or diagnostics when needed. Keep the report local and
remove it when no longer needed. For example, in PowerShell 7.4+ with a private
external temporary directory, run this as a script from the checkout root.

```powershell
$report = [IO.Path]::GetTempFileName()
[Console]::Error.WriteLine("Private report at $report")
bun src/app/cli.ts quality test --file tests/unit/quality-reports.test.ts --allow-execution --json > $report
$code = $LASTEXITCODE
$r = Get-Content -Raw -LiteralPath $report | ConvertFrom-Json -ErrorAction Stop
if (!$r.status) { throw "Missing quality report (exit $code)" }
$r | Select-Object status,reason,check,tool,version,revision,scope,summary,evidence,
    @{n='passes';e={ $_.invocations | Select-Object name,status,summary }},
    @{n='errors';e={ $_.findings | Where-Object severity -in 'error','fatal' | Select-Object -First 5 }} |
    ConvertTo-Json -Depth 6
exit $code
```

Do not paste raw streams, JUnit or LCOV into Task Notes.

## Planning records

Use the [planning commands](../guides/CLI-INSTRUCTIONS.md#collaborative-planning).
[Planning services](../../src/features/planning/services/planning.ts) use the selected
owner's flat Markdown store. Keep the parent pin on the child. Resolve pins and check
the expected revision under the shared Task graph lock before publication. Preserve
existing milestone creation keys, unknown Markdown and historical claims.
[Progress](../../src/features/planning/services/progress.ts) derives reverse links,
readiness and the assessment basis from the local snapshot. [Dependency impact](../../src/features/planning/domain/impact.ts) shares prerequisite
assessments only within that snapshot. Keep direct readiness independent from
review blockers. Extend the basis for new acceptance inputs. Keep record revision conflicts independent from evidence relevance.

## Continuity evidence

The [CLI](../../src/features/continuity/cli/continuity.ts) exposes the [checkpoint workflow](../guides/TASK-CONTINUITY.md).
[Context](../../src/features/continuity/services/context.ts) resolves the selected owner and Task.
[Storage](../../src/features/continuity/services/store.ts) publishes immutable snapshots.
[Execution](../../src/features/continuity/services/continuity.ts) brackets managed checks.
[Evidence](../../src/features/continuity/services/evidence.ts) assesses the original inputs,
profile selection and artifact digest. Use the [reuse rule](rules/verification.md#builds-and-reuse)
for eligibility. See [CLI regressions](../../tests/cli/cli-continuity.test.ts) for interruption
and handoff examples.

## Scope and transport

- [Scope tree](../../src/infrastructure/storage/scope-tree.ts) and [external workspaces](../guides/EXTERNAL-STORAGE.md#project-scopes):
  the Organization groups Projects, the Project groups Repositories, and a Repository identifies
  a source binding. Each can own records. A Repository or Project may stand alone. Membership
  comes from the marker, active bindings from configuration. Use the [registry resolver](../../shared/external-storage.ts) and [layout transaction](../../src/infrastructure/storage/layout.ts) for owner paths and moves. Resolve by key, never by display
  name or directory position. Aggregate by owner and ID. Relocation must preserve identity.
- [Registry operations](../../src/features/workspaces/services/external.ts) acquire the workspace marker lock before
  [ordered owner locks](../../src/infrastructure/storage/scope-registry.ts). Record edits start with the owner
  locks and revalidate the pinned binding before the record operation. Never acquire the registry lock
  inside an owner lock. The [Dashboard](../../src/features/workspaces/services/setup.ts) takes all owners covered by the
  displayed revision in that order, including detached owners. Recheck access, physical identity and the
  client revision inside those locks before mutation.
- [Project storage](../../src/app/project-storage.ts): use the [root definitions](DEVELOPMENT.md#local-storage).
  External data persists across source branch changes. Use the checkout for source revision
  evidence without committing external records there. Inspect [locks](../../src/infrastructure/storage/record-locks.ts)
  and [replacement](../../src/infrastructure/storage/replace-record.ts) for concurrent writes.
- [Browser API](../../src/app/api/index.ts): preserve authority and origin checks, the
  `X-DevKit-Session` lifecycle and original request mount through asynchronous changes.
  Keep read, mutation and project management distinct. Published snapshots are read-only.
- [MCP server](../../src/app/mcp/server.ts) and [tools](../../src/app/mcp/tools.ts):
  use the official server SDK for stdio and discovery. Follow the [launch and write contract](../guides/EXTERNAL-STORAGE.md#local-mcp).
  Exercise the [grant and protocol fixtures](../../tests/integration/project-core.test.ts) for changes here.
  Hold each request ID and admission slot through handler settlement, including started sibling reads.
  Derive hierarchy, resources and write capabilities from the same live subset of launch grants.
  Reserve stdout for protocol frames. Keep diagnostics on stderr.
- Translate expected failures at the owning adapter. Keep structured output parseable and
  existing errors distinguishable. Explain what failed and a safe next action. After cancellation
  during a write, verify the stored outcome before reporting or retrying.

## Versions and engine

| Contract | Authority |
| --- | --- |
| Product version | [Root package](../../package.json), checked against the [engine package](../../engines/groma/package.json) by [release tooling](../../scripts/release/product-version.cjs). |
| DevKit data schema | [DEVKIT_DATA_VERSION](../../src/shared/constants/index.ts), [configuration parser](../../src/infrastructure/storage/parse-config.ts) and [serializer](../../src/infrastructure/storage/config-serialization.ts). |
| OKF version | [OKF profile](../../engines/groma/src/features/okf/okf-profile.ts). Preserve authored ownership and relationships separately from inferred evidence. |
| Engine and scanners | [Work source](../../engines/groma/packages/work-source/src/index.ts), engine exports and `scannerHost` (including registry fixtures), [scanner packages](DEVELOPMENT.md#building-scanner-packages). Do not derive scanner API versions from the product version. |

The [host adapter](../../src/features/architecture/api/groma-plugin.ts) distinguishes read, write,
scan and plugin management. Preserve each check for linked roots and background operations.
Use each scanner's manifest and native build configuration. Keep discovery lazy, classifications
intact and platform libraries available to workers. Verify source and [compiled entrypoints](../../scripts/build/build.ts)
when changing runtime assets. See [reference coverage](REFERENCE-COVERAGE.md) for attribution.

## Performance evidence

For task loading use [the benchmark](../../scripts/benchmarks/benchmark-task-loading.ts) via
`bun run benchmark:task-loading`. Record revision, platform, runtime, dataset, surface and caching
conditions. Compare equivalent repeated measurements, reporting distribution and units separately
for cold and warm runs. Check ID sets, counts and sentinels before interpreting timing.
For other workloads use their actual entry point and identify the measured resource. Report noise
and tradeoffs. A faster incorrect result is a regression.
