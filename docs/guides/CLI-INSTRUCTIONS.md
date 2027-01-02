# CLI Reference

Full command reference for DevKit. For getting started, see [README.md](../../README.md).

Download the executable for your OS and CPU from [GitHub Releases](https://github.com/NguyenHien-8/devkit/releases) and compare its SHA-256 with the entry in `SHA256SUMS`. Rename the file to `devkit` on Linux and macOS or `devkit.exe` on Windows. On Linux and macOS, run `chmod +x devkit`. Put the file in a directory on your `PATH` and run `devkit --version`. For a local build, see [Development](../development/DEVELOPMENT.md).

## Project Setup

For new projects, `devkit init "My Project" --defaults --task-prefix DEV` creates IDs such as `DEV-1`. Keep the current prefix when reopening an existing project.

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Initialize project | `devkit init [project-name]` (creates devkit structure with a minimal interactive flow) |
| Re-initialize | `devkit init` (preserves existing config, allows updates) |
| Advanced settings wizard | `devkit config` (no args) — launches the full interactive configuration flow |

For a graphical setup, run `devkit browser` in the project folder and choose **Initialize here** in **Projects**. To switch between checkouts and [external workspaces](EXTERNAL-STORAGE.md), run `devkit browser --setup <sources> --storage-parent <data-parent>` on loopback.

`devkit init` keeps first-run setup focused on the essentials:
- **Project name** – identifier for your devkit (defaults to the folder name on a first run and to the existing project name when init runs again).
- **DevKit folder** – choose `devkit/`, `.devkit/`, or a custom project-relative path.
- **Config location** – for built-in folders, choose folder-local `config.yml` or root `devkit.config.yml`; custom paths use root `devkit.config.yml`.
- **Advanced settings** – choose whether to run the [advanced wizard](ADVANCED-CONFIG.md).
- **Agent instructions** – choose whether to add missing DevKit sections to `AGENTS.md` and an existing `CLAUDE.md`. DevKit preserves your other text.

The advanced wizard includes interactive Definition of Done defaults editing (add/remove/reorder/clear), so project checklist defaults can be managed without manual YAML edits.

You can rerun the wizard anytime with `devkit config`. Scripted setups can pass `--defaults`, `--no-git`, `--task-prefix <prefix>`, `--devkit-dir <path>`, and `--config-location <folder|root>`.

Scripted runs install instructions by default. Use `devkit init "Shop" --defaults --no-agent-instructions` to skip new sections. Only `devkit init` can add them. Existing outdated sections are refreshed on init and when you open the terminal or web interface.

Humans can run `devkit instructions` (or `devkit instructions authoring`) to read the shipped human guides, and AI agents run `devkit agent-instructions` to read the agent workflow guides.

## Opening an existing project

DevKit 1.1.0 requires exactly one `devkit_data_version: v2.2.0` entry in each project and workspace configuration, including external storage. New configurations declare it automatically. This version is independent of `devkit --version` and the [JSON output schema](#stable-json-output).

DevKit refuses missing, malformed, older and newer schema versions before editing records. Keep the original files intact and use a compatible DevKit version or restore a compatible backup. Changing a version label alone does not convert data.

For v2.2.0 records, run `devkit doctor` to review findings. `devkit doctor --fix` can repair clear Markdown boundaries. Restore invalid UTF-8 from a trusted copy before repair. A file changed since preview requires a new review.

### Agent setup for existing projects

Run `devkit init` in the project to install missing instructions. Keep the existing project name and review the [setup options](#project-setup). DevKit refreshes managed sections in `AGENTS.md` and an existing `CLAUDE.md`, preserving surrounding text. To manage the instructions yourself, remove the entire marked section and decline installation on later setup runs.

### Editing records

Use `devkit doc edit` for document changes and `--label` for writing labels. On edit, supply a full replacement list, use `--add-label` or `--remove-label`, or clear it with `--clear-labels`. Empty list values stop the edit. Use `--clear-assignees` to unassign an existing record. See [task management](#task-management) for takeover rules and [JSON output](#stable-json-output) for schema changes.

## Work with several projects

For branch-independent records, see [Project scopes](EXTERNAL-STORAGE.md#project-scopes) and [local MCP](EXTERNAL-STORAGE.md#local-mcp).
Use `devkit workspace discover <directory>` to list checkouts and `devkit workspace external <directory> <repositories...>` to create a workspace. External project keys remain stable when you relocate a checkout. Display names can repeat.

For repository-local workspaces, list child project paths under `projects` in `devkit/config.yml` (or `devkit.config.yml`) or run `devkit workspace add ./services/api ./apps/web` in the folder you open as your workspace. Every project in the workspace tree must have a unique project name. Run `devkit workspace list --plain` (or `--json`) to see the project IDs, relative paths, prefixes, and task counts. Pass `--project <project>` before or after any command to run inside that project (for example, `devkit task view TASK-1 --project api --plain` or `devkit board --project api`). Pass `--project .` to target records stored directly in the workspace root.

| Action | Example |
|--------|---------|
| List workspace projects | `devkit workspace list --plain` (or `--json`) |
| Add projects to workspace | `devkit workspace add ./services/api ./apps/web` |
| Remove project from workspace | `devkit workspace remove api` |
| Target one project | `devkit --project api task list --plain` |
| Target workspace root records | `devkit --project . doc list --plain` |

Run `devkit init` in the workspace folder to install or refresh the startup instruction in `AGENTS.md` (and `CLAUDE.md` when present). The instruction runs `devkit agent-instructions` in the current folder. A person or agent starting inside a child project uses the usual project commands and sees only its own records.

## Collaborative planning

Use only the records you need. For a correction, a standalone Task is enough.
For shared requirements, first select one owner with `--project <key>` in a workspace.
At a workspace root planning commands use its own records. Inspect active and archived
lists before creating anything. Use the actual IDs returned by each step.

```sh
devkit roadmap create "Offline operation" --goal "Recover interrupted sessions" --scope "Local data" --priorities "Recovery first" --outcomes "No lost entries" --json
devkit milestone add "Resume" --roadmap r-1 --outcome "Open the last saved checkpoint" --release-goal "Resume without network"
devkit specification create "Restore state" --milestone m-0 --description "Continue at the next unfinished action" --requirements "Load a validated snapshot" --failures "Reject a corrupt snapshot" --acceptance "Report the last saved action" --json
devkit task create "Validate snapshot" --specification spec-1
devkit task create "Render next action" --specification spec-1 --dep TASK-1
devkit task list --specification spec-1 --ready --json
devkit specification view spec-1 --json
devkit milestone plan m-0 --json
devkit roadmap view r-1 --json
```

Roadmaps and Specifications support `list`, `view`, `create`, `edit`, `archive` and
`restore`. Use `--plain` or `--json`. Filter lists with `--archived`, `--search`
or, for specifications, `--milestone`. For paged matching use `search "text" --type specification`
or `--type roadmap`. Use `--title` to rename. A specification also accepts `--scope`,
`--exclusions`, `--constraints`, `--behavior`, `--nonfunctional` and `--guidance`.
Write one observable criterion per line in `--acceptance`. Keep shared implementation
guidance here and optional individual plans on Tasks. Dependencies determine order.

For each change read the current record and supply its `--revision`. On conflict, read
again and reconcile human edits. Review affected Tasks, dependents, draft links, issues
and evidence before changing a requirement. Use `--ref doc-1 --ref decision-1` to set
all supporting links, `--add-ref` or `--remove-ref` for individual changes, or
`--clear-refs` to detach all. Use managed records with creation timestamps in this owner.
Inspect proposed, missing or superseded decisions before verification.

- Use `milestone plan m-0 --roadmap r-1 --revision <revision>` or `--clear-roadmap`.
  Setting an outcome also assigns a creation key to older milestones without one.
  A release goal does not select a product version or publish a release.
- Use `specification edit spec-1 --milestone m-0 --revision <revision>` or
  `--clear-milestone`. A linked Task keeps its explicit milestone. When initially
  unassigned it takes the specification's milestone. Resolve conflicting assignments
  before moving a specification. Inspect each child, detach with `task edit TASK-1
  --clear-specification --revision <revision>`, then explicitly relink using
  `--specification` and the matching milestone. Clearing a specification leaves the
  Task's milestone intact. Archive preserves links and reserves IDs. Restore parents
  before linking children. No planning operation deletes a subtree.
- Each command publishes a single planning record. After interruption inspect the
  list, current revision and Task checkpoint before repeating a step. Within an owner,
  `.::id#key` pins the local target across display renames. Use the full reference
  when a number may have been reused. Never copy pins between owners.

### Verify a specification

`view` summarizes this checkout and owner, including archived work. Review
`progress`, unresolved links and each Task's criteria, notes and verification
records. For workspace links use `milestone list` for cross-project progress.
A completed Task alone does not verify its specification. After observing all
requirements and checking the evidence on the displayed inputs, record the finding.

```sh
devkit specification verify spec-1 --revision <revision> --basis <basis> --evidence "Observed result, checks, revision and limits"
```

This records an explicit human or authorized agent assessment. It executes no checks
and grants no release authority. Missing, stale and verified claims are distinct.
Changed requirements, parent outcomes, supporting records or relevant work invalidate
the affected assessment. Review again before appending fresh evidence. Previous claims
and Task statuses are preserved. Code Quality and Continuity still govern whether test
results can be reused. Planning records are local and excluded from static publication.

A Task's readiness still follows its direct dependencies. For a Specification,
`affectedTasks` lists downstream work outside its membership. Review evidence
also follows indirect prerequisites, including their linked requirements.
`verificationBlockers` identifies one blocking example per direct branch.
Check those Tasks for the next action. The blocked count includes review blockers
even when a Task is already complete or directly ready. Reclosing a prerequisite
after a recorded reopening requires a fresh assessment. Use
[Task Continuity](TASK-CONTINUITY.md#save-and-resume) to resume linked work.

## Task continuity

Use [Task Continuity](TASK-CONTINUITY.md) to checkpoint progress, inspect changes and resume from the last safe action across sessions. Start with `devkit continuity --help`.

## Code Quality

Use `devkit quality query --json` for saved results. The [local dashboard guide](../development/QUALITY.md#local-quality-dashboard) covers filters, test history, source access and comparison limits.

Use one trusted checkout at a time. From a workspace select a repository with
`--project <key>`. External storage resolves its registered source. Aggregate scopes
cannot run tools. Inspect scripts, dependencies, test preloads and configuration first.
`--allow-execution` authorizes that invocation, including project code running with
your account's permissions. This is not a sandbox. Avoid running untrusted projects.
No check installs tools or requests automatic fixes.

Inspect a package before authorizing a check. Passive discovery reads configuration and
resolves binaries locally. It never probes a version, runs a profile or installs
a dependency. Availability means detected, with compatibility checked at execution.
Use `inspect --provider <id> --allow-execution` to explicitly authorize version
probes. See [native toolchains](../development/QUALITY.md#native-toolchains) for
provider IDs, prerequisites, report formats and mixed-package profiles.
A plan shows the fixed arguments, any private report paths as placeholders and
whether an authorized profile script still needs to resolve the file list.

```sh
devkit quality inspect --json
devkit quality inspect --provider node --coverage --allow-execution --json
devkit quality plan test coverage --provider node --json
devkit quality run test coverage --provider node --allow-execution --json
devkit quality plan lint format-check --provider biome --json
devkit quality plan test coverage --profile platform --json
devkit quality run type-check --package-root packages/client --allow-execution
devkit quality run test coverage --file tests/math.test.ts --allow-execution --json
devkit quality biome --allow-execution --json
devkit quality types --allow-execution --json
devkit quality test --allow-execution --file tests/unit/quality-reports.test.ts --coverage --json
devkit quality test --allow-execution --profile platform --json
```

- **biome** uses the project's installed Biome and root `biome.json` or `biome.jsonc`
  to check formatting, imports and lint. It never passes `--write`.
- **types** runs the project's own `check:types` package script through Bun.
  The tool version identifies the Bun runner. Child tools and checks belong to the script.
- **test** uses Bun's native discovery and project settings unless you select one file or profile.
  Both Bun checks require an installed Bun and respect an exact `packageManager` Bun pin.
  `--coverage` adds LCOV to the same run. DevKit uses a fresh temporary directory
  and removes it afterwards. Without JSON, successful coverage output goes to stdout.
  Redirect it outside the checkout if you want a file.

For single checks select one provider per invocation. `run` prints a short diagnostic summary by
default. Existing named commands keep their native output. `test coverage` and
`lint format-check` each use one native pass per selection. `format` would
modify files and is unsupported. Choose `--package-root` explicitly for each
monorepo package. Files and commands are relative to it. Select a nested
repository or DevKit owner directly instead of traversing a scope boundary.

The optional `quality.json` beside the owner's DevKit records (normally
`devkit/quality.json`) can select providers and classify inventory. For example,

```json
{
  "providers": { "lint": "biome" },
  "modules": { ".": "application", "packages/client": "client" },
  "languages": { "bin/start": "javascript" },
  "include": ["packages/**", "bin/**"],
  "exclude": ["**/generated/**", "**/fixtures/**"]
}
```

An explicit provider or named command wins over configured defaults. Otherwise
DevKit requires exactly one available compatible provider. Invalid choices and
conflicting defaults fail without running a check. The file cannot set a command,
executable or permission. Native tool files and scripts control actual execution.
Inventory paths are owner-relative with forward slashes. The longest matching
module directory wins. Language keys override exact paths. Each glob list replaces
its default. With explicit includes, unknown formats remain unsupported. Otherwise
the inventory selects recognized sources, omitting generated, vendor, dependency,
declaration, test and fixture paths. Reports retain package-relative line identities.

Only `passed` exits zero for an executed check. Inspect `status` before consuming evidence. A failed check,
unavailable tool, execution error, invalid report, cancellation or stale result
cannot certify the checkout. Invalid arguments, authorization and project selection
errors can stop before a report exists. JSON includes the selected check, tool,
version, opaque local project identity, scope, duration in milliseconds, findings,
summary and raw output with process exit code. Keep diagnostics private.
Report schema 1 adds the provider, delivered capabilities, package root, host
and executable identity, per-pass outcomes and SHA-256 report digests. Cite a
verified `evidence.reference` with revision, scope, result and limitations in
Task Notes or Specification evidence. Keep the full report privately outside
the checkout. The reference identifies the observation. It grants no permission,
proves no later freshness and never accepts a requirement automatically.

### Evaluate coverage gates

Use `devkit quality coverage --history report --reference <quality-ref>`
for Markdown or add `--report-format json`, `html` or `lcov`. See
[native coverage gates and reports](../development/QUALITY.md#native-coverage-gates-and-reports)
for baseline selection, diagnostic snapshots and exit status.

### Inspect coverage gaps

Run `devkit quality coverage --history gaps --limit 10` in a repository
with saved observations. Use [offline coverage analytics](../development/QUALITY.md#offline-coverage-analytics)
for snapshot comparisons, patch coverage, trends and optional Architecture context.

### Import a coverage campaign

Run `devkit quality coverage --json` in the selected Git owner to obtain the
schema version, owner, repository and full revision. Keep reports and the
manifest in an ignored directory in that clean checkout. Imports are read-only
unless you request [private coverage history](../development/QUALITY.md#private-coverage-history)
with `--persist`. They never run project tools or supply a local Task approval.

```sh
devkit quality coverage --manifest coverage/campaign.json
devkit quality coverage --manifest coverage/campaign.json --details --json
devkit quality coverage --manifest coverage/campaign.json --base-revision <full-sha> --json
devkit quality coverage --manifest coverage/campaign.json --lcov
```

Replace placeholders in this single-package example. Name every expected
invocation upfront. For additional passes append a distinct report and scope.
Each report repeats the campaign identity and binds its raw UTF-8 bytes and
original source bytes using lowercase SHA-256.

```json
{
  "schemaVersion": 1, "owner": "<owner>", "repository": "<repository>",
  "revision": "<sha>", "campaign": "sample", "expected": ["unit"],
  "reports": [{
    "origin": {
      "owner": "<owner>", "repository": "<repository>", "revision": "<sha>",
      "campaign": "sample", "scope": "unit", "provider": "native",
      "platform": "linux-x64", "version": "1.0", "format": "lcov",
      "packageRoot": "packages/api", "digest": "<report-sha256>"
    },
    "file": "coverage/native.info", "languages": ["python"],
    "sources": {"app.py": {"path": "app.py", "sha256": "<source-sha256>"}}
  }]
}
```

To keep a missing producer's files in the eligible denominator, declare the
full package-to-language selection at manifest level, for example
`"packages":{"packages/api":["python"]}`. Reports must stay within that
selection. Without it, supported languages come from report declarations.
Inventory always lists recognized production sources, including unsupported ones.

Paths in `sources` use exact native names as keys and slash-separated
package-relative targets. For absolute keys declare an absolute `sourceRoot`
on that report. Use `packageRoot: "."` at repository level. An authoritative
generated-to-original mapping may supply a complete one-to-one `lineMap`
on the source entry, for example `{"8": 2}` for a single generated line 8.
Supply `generatedSha256` on that entry when the reported file differs from the
target. The generated file must exist in the package outside production inventory.
Both coordinate sets and digests are checked. Native reports and maps stay private.

To translate producer paths add `"prefixes":[{"from":"/ci/app","to":"."}]`
to the report. Longest complete prefix wins. Windows drive letters, UNC roots
and mixed separators are accepted. Preserve the exact case and Unicode spelling
of every directory and filename. No suffix search, parent traversal or URL
resolution occurs.

For a flat Source Map v3, bind the generated file in `sources` as follows.

```json
{
  "dist/main.js": {
    "path": "dist/main.js", "sha256": "<generated-sha256>",
    "sourceMap": {
      "file": "coverage/main.js.map", "sha256": "<map-sha256>",
      "originals": {"src/app.ts": "<original-sha256>"}
    }
  }
}
```

Map artifacts use repository-relative paths. Map sources (including any
`sourceRoot`) and optional `file` use package-relative paths. The originals
must be tracked. Each measured generated line must map from column zero
to one original line across all segments. Bundles may span originals.
Repeated projections use binary union. Use native reports for branch,
function and statement attribution. Ambiguous spans and non-line mappings
are rejected. Limits include 4 MiB per map, 1,024 sources per map, 250,000
segments across maps and the bounded JSON reader's 65,536-character strings.

For the selected workspace, Organization or Project, run
`devkit quality coverage --rollup --manifest coverage/campaign.json --json`.
Each active repository supplies its own manifest at that relative path.
The command reports separate revision partitions and combined file and line
counts. Unavailable repositories make the rollup partial. Invalid manifests
block the operation. Use individual repositories for LCOV and patch exports.

See [measurement compatibility](../development/QUALITY.md#measurement-compatibility)
before declaring shared instrumentation across environments.
Verify the producer and mapping authority separately. Hashes detect byte changes
but do not authenticate whoever prepared a manifest.

Set `origin.format` to a [registered identifier](../development/QUALITY.md#coverage-reader-contracts)
or `auto`. Omitting it also selects detection. The reader checks the content
even when the format is explicit. The manifest limit is 4 MiB with 64 scopes.
A campaign can read 64 MiB of reports, 50,000 source records, two million
units and 256 MiB of source text with a 16 MiB limit per source.

Use `--details --json` for native units, excluded lines, aggregate counters
and the resolved schema versions. `nativeFiles` includes files measured only
by other metrics. `measured`, the line totals and the patch intersection use
identifiable lines only. Missing or incompatible scopes return a nonzero exit
code, as does a campaign with no measurements. A complete campaign can
contain non-line data. `--lcov` requires a complete campaign with line
identities for each measured file and exports binary line hits only. The
projection notice goes to stderr. Import never satisfies a local quality gate.

### Quality profiles and gates

A quality profile groups checks across providers. A native test profile selects
Bun passes inside one check. Both are optional. Add profiles and policies to the
owner's existing `quality.json` alongside provider defaults and source rules.

```json
{
  "profiles": {
    "parser": {
      "checks": [
        { "id": "style", "capabilities": ["lint", "format-check"], "provider": "biome" },
        { "id": "unit", "capabilities": ["test", "coverage"], "file": "tests/parser.test.ts", "criteria": [1] },
        { "id": "types", "capabilities": ["type-check"], "after": ["unit"], "required": false }
      ],
      "policy": "review",
      "concurrency": 1
    }
  },
  "policies": {
    "review": { "maxSkipped": 0, "informational": ["maxSkipped"] }
  }
}
```

```sh
devkit quality profiles --json
devkit quality plan --quality-profile parser --json
devkit quality run --quality-profile parser --allow-execution --json
devkit quality evaluate --quality-profile parser --json
devkit quality evidence --reference quality:v1:<digest> --json
devkit task edit TASK-1 --add-ref quality-profile:parser
devkit quality status --task TASK-1 --json
devkit quality run --task TASK-1 --allow-execution --json
```

Replace placeholders and use the exact owner's Task ID. A Task opts in with
one profile reference. A project run without `--task` has a separate receipt.
Plans are passive. A check's `profile` defers native discovery until execution.
Use one `file` or `profile` per test selection, relative to its `packageRoot`
(default `.`). Explicit providers override project mappings. A profile cannot
supply executable code. CLI selection overrides are rejected.

Checks run in declared order. Each `after` names earlier checks. The planner
combines equivalent native work, including compatible coverage requests.
Optional coverage stays separate if its failure could invalidate a required test.
Only disjoint package roots with independent providers can share a batch
(`concurrency` 1–4, default 1). Native test pass order and isolation are unchanged.
A profile accepts `timeoutMs` and `maxOutputBytes` for the combined checks.
CLI limits can only reduce these budgets. A profile expands to at most 32 jobs.

Read schema 1 `checks` for execution status, metrics, limitations and references.
Inspect `gates[].conditions` for observed and required values. Profile evaluation
exits zero for `verdict: passed`. Resolve `remaining` before acceptance.
A required check needs available tools, valid evidence, no errors and, for tests,
at least one pass with no failures. Use `maxWarnings`, `maxSkipped`, `maxTodo`
and `minCoverage` (0–100 percent of **measured** production lines). Coverage
requires measured lines. Unmeasured files cannot establish repository-wide coverage.
`minMeasurement` checks the percentage of eligible files with executable
records, including zero-hit files. `maxUnmeasured` bounds eligible gaps.
Use `completeReports: true` to require measured production lines in every pass,
`requiredScopes` for pass names, `requiredSources` for package-relative measured
paths and `moduleCoverage` for a map of module names to measured line thresholds.
These conditions apply per coverage check. Optional checks cannot supply a
mandatory metric. The project author chooses thresholds and may list metrics
in `informational`.

Use `noCoverageRegression: true` with `--baseline quality:v1:<digest>` for a
distinct portable reference. Across clean commits the selection, inventory,
tool, instrumentation inputs, platform and executable identities must still
agree. Differences make regression unresolved. For `minPatchCoverage` select
the baseline at collection time. The check needs actual changed executable
lines, a resolvable Git diff and measurements for changed production sources.
Unavailable comparisons block mandatory conditions. A comparison never grants
execution reuse for a different revision.
Only explicitly informational metrics or optional checks can fail without blocking.
Project settings cannot waive independent CI, review or release requirements.

Profile execution publishes compact, content-addressed observations and an atomic
receipt under the external owner's `continuity/` or the user's private
`~/.devkit-continuity/` directory. The owner store refuses overflow at 4096
entries or 128 KiB per file. Preserve referenced records when archiving.
The profile reference resolves the stored observation. `nativeReference` links to
the original single-check report. Older report identifiers alone cannot reconstruct
missing observations. Keep raw reports and sensitive details private.

`evaluate` and `status` inspect existing evidence without running project code.
A threshold can change the verdict without replaying unaffected measurements.
A tool that checks the changed configuration itself needs fresh evidence.
A different HEAD, owner, requirements, selection, relevant inputs, executable or
environment invalidates the corresponding result. Native plans require authorized
rediscovery. Nonportable observations require live review and never transfer to a
new session. Use [managed checks](TASK-CONTINUITY.md#manage-verification) when
working from a checkpoint. Extra pinned inputs and related repositories isolate
the receipt from ordinary Task runs.

`criteria` lists positive acceptance item indices. A gate never checks a box,
approves a Specification or closes a Task. The Specification view reports required
gates and keeps reviewed claims separate. A local claim appended to an otherwise
unchanged verified revision can be assessed against its original inputs
(`historical: true`). It cannot certify the edited checkout or authorize a new
claim. Keep project records in External Storage when verification must stay
independent of record writes.

### Test profiles and evidence

Use `--profile <name>` instead of `--file` when the repository defines a
`quality:plan:<name>` package script. It writes a JSON array of named Bun test passes
to stdout. For example, `[{"name":"unit","files":["tests/math.test.ts"],"args":["--isolate"]}]`.
Each pass selects distinct local files. Optional arguments cover isolation,
parallelism, concurrency and timeout. Optional `env` sets test variables such as
`DEVKIT_TEST_SKIP_DOM_PRELOAD` to strings or clears them with null. Profile-supplied test executables must resolve to files in the selected package. See
[plan validation](../../src/features/code-quality/providers/profiles.ts).
Missing profiles fail without falling back to unrestricted discovery.

Check `status` for execution and `evidence` for reuse. Each Bun invocation writes a
private JUnit report (`raw.junit`). DevKit checks its file set against explicit
selections and its suite and testcase counts against the terminal summary. A pass
requires a completed test. Platform skips and TODOs are allowed alongside executed
tests. Missing, contradictory or all-skipped results cannot certify a run, even
when Bun exits zero. Bun's per-file GitHub Actions properties are metadata only.
A missing, unreadable or inconsistent report invalidates evidence. Inspect
`raw.reportErrors` and the [structured diagnostics](../development/QUALITY.md#native-coverage-on-github-actions) alongside the original exit code, streams and any parsed terminal
totals. Those totals describe execution even if validation failed.

`--timeout-ms` sets one deadline for the check (default 3,600,000 ms), independent
of Bun's individual test timeout. `--max-output-bytes` limits combined stdout,
stderr, JUnit and LCOV across tool probes, planning and passes (default 64 MiB).
Both accept positive integers up to 2,147,483,647. Exceeding a limit returns
`error` and prevents reuse. Captured output may be partial. Allow time for cleanup.

A non-Git or unborn checkout has no verified revision. Git evidence binds HEAD,
the index and working changes. DevKit hashes files marked assume-unchanged,
skip-worktree or fsmonitor-valid and treats these states as dirty for reuse.
Git status includes submodule changes even with `ignore=all`. The parent index records
gitlink commits but cannot certify nested worktrees. A check with indexed submodules
can pass with `unverified-submodules` and both evidence flags false.
It fingerprints the selected tool, local configuration chains, lockfiles,
direct dependency manifests and entrypoints, selected tests, profile plan and
test executable inputs. Changes observed between passes invalidate the result.

`verified` covers observed revision and report checks. Portable reuse requires
`reusable: true` and matching project, revision, scope, tool version, inputs and
environment. Check `evidence.limitations` when reuse is refused. Ignored paths,
opaque scripts, unresolved inputs, bundle assets and installed dependency trees
can prevent reuse. DevKit does not hash all of `node_modules`. Transient changes
between observations and undeclared external inputs still require separate review.

Profile coverage requires `--json`. Each entry in `invocations` retains its own
raw diagnostics and LCOV. A single invocation keeps the top-level `raw` and
`coverage` fields. Inspect `invalidLcov` for rejected data. Unresolved or external
sources appear in `coverage.excluded` and prevent certification. The profile
`aggregate` counts each canonical source line once, covered if any pass hit it.
Different line sets for one file prevent aggregation. Never add totals across runs.

For a stable versioned checkout, `--coverage --json` also reports an `inventory`
of production candidates by module. `measured` means at least one observed line
was hit. `uncovered` means executable lines were reported with zero hits.
`unmeasured` means that no compatible line evidence is available. `unsupported`
identifies known native sources outside Bun instrumentation. Only the first two
contribute line counts. Compare `inventory.totals` with `inventory.sources` before
interpreting any percentage. The [selection rules](../development/QUALITY.md)
describe the supported paths and exclusions.

`inventory.lcov` contains sorted project-relative line hits for compatible files.
External modules remain in the original report. Conflicting source line sets are
listed in `inventory.incompatible`. In either case this partial view cannot certify
the run. Check both evidence flags before reusing results. A missing project
source, failed pass, invalid report or stale checkout prevents inventory export.

## Branch visibility and concurrent edits

Task lists, search, boards, statistics and exports use the configured branches of each selected project. Documents and decisions use the same scope. Drafts stay in the current checkout. In a workspace, use `devkit --project api task view 7 --plain` to choose a project if several have task 7.

- `devkit config set checkActiveBranches false` limits the view to this checkout. With checks on, DevKit includes local branches and the files currently checked out in linked Git worktrees, including uncommitted and new files.
- With checks off, a task edit uses the text in this checkout, even if another branch has different text. To protect work elsewhere, DevKit still reads other local branches and linked worktrees, but never remote branches, when you:
  - assign a task. It reads only the copies of that task and stops if someone holds it.
  - add a dependency, also with `task create --dep`, or move a task with dependencies to drafts or back. It reads all tasks there and stops if they would form a cycle.
  - replace a decision with an existing one, with `decision supersede --with` or `decision edit --superseded-by`. It reads all decisions there and stops if they would form a cycle, or if another branch has a newer version of the decision you edit.
  - create a task, milestone, document or decision, promote a draft, or adopt a document. It reads only linked worktrees to pick a free ID. A branch without a worktree can already use that ID.
- `devkit config set activeBranchDays 0` includes all branch tips by default. A positive limit applies to historical branches. The age limit never frees an occupied ID or hides an assignment during a claim.
- `devkit config set remoteOperations false` excludes remote branches and stops fetching. With remote operations and branch checks enabled, DevKit refreshes `origin` on reads when due and about once a minute in live views. Work in a separate clone becomes visible after a push and a fetch. Run `git fetch --prune origin` for an immediate Git refresh.
- A failed fetch leaves the last fetched branches readable. Before allocating an ID or changing a task assignment, DevKit requests a fresh check when `origin` is enabled. If it fails, retry when connected or explicitly choose local operation. Independent clones cannot guarantee exclusive ownership before they exchange changes.

Each task keeps one displayed version. Changes to status, assignees and labels have independent times in `field_updated_at`. Other task content comes from one version. A label added at 10:05 does not undo a status set at 10:00. An explicit change back to an earlier status can win. For older files and hand edits, DevKit compares Git history and uses the file time for uncommitted changes when needed. Clock differences can affect the order.

Edits always target a file in the selected checkout. Follow the branch named in a refusal to edit a task, document or decision that comes from elsewhere. Local task readiness checks the prerequisites available here. A dependency finished elsewhere can still block local work.

To claim a task, use `devkit task edit 7 -a @sam`. If someone is assigned, even under the same name, the first attempt stops before applying the edit. Review the current holder. To confirm, repeat the same single-task command with `--take-over` and the revision printed by DevKit. If the assignment changes, review the new holder before trying again. Clearing an assignment with `--clear-assignees` also requires confirmation.

DevKit processes coordinate saves and ID allocation through short local locks. A busy record can be retried after the other edit finishes. If an editor reports that the file changed, review the latest record before replacing text. External editors and other clones do not share these locks. A successful file save can outlive a failed Git commit. Check the saved file and `git status` before repeating the command.

### Do not overwrite newer text

By default, an edit replaces the stored text, even if someone changed it after you read it. To prevent this, pass `--revision` with the revision that you read:

```bash
devkit task view 7 --plain    # prints "Revision: 3f9a1c4b2d5e"
devkit task edit 7 --plan "New plan" --revision 3f9a1c4b2d5e
```

If the task has changed in the meantime, devkit refuses the edit, saves nothing and exits with code 1. Read the task again, add your change to the new text and repeat the edit with the new revision. `draft edit`, `doc edit` and `decision edit` have the same flag.

Use the flag when an edit replaces text that you read earlier: a description, plan, notes, final summary, document body or decision section. `--append-notes` and `--comment` keep the other text and do not need it.

- `task view`, `draft view` and `decision view` print the revision with the other metadata. `doc view --plain` prints it to stderr, because stdout is the exact file. In `--json` output, it is the `revision` field.
- A successful edit prints the new revision, so the next edit needs no new read.
- Task and draft revisions cover the displayed text, status, assignees, labels and their field timestamps. Returning to a previous value still invalidates an earlier revision. A no-op edit or changing only the board position preserves it.
- The edit forms in the browser use the same check. They show a notice when a newer version exists.

## Documentation

Use the document ID for a managed record or the exact path under the configured docs folder for an ordinary Markdown file, including nested README files. Prefix the path with `./` to select that file even when a managed document has the same ID. Change its title or body with `doc edit`, adopt it into a managed ID with `doc adopt`, or press `e` in the interactive document reader. The first edit to a file without front matter saves its displayed title in a new header. Other metadata and the filename stay intact. Lifecycle commands such as archive, promote, and demote require a managed ID. DevKit skips files and folders whose name starts with a dot, such as `.trash/`, in the docs and decisions folders.

- Document IDs are global across all subdirectories under `devkit/docs`. You can organize files in nested folders (e.g., `devkit/docs/guides/`), and `devkit doc list` and `devkit doc view <id>` work across the entire tree. At a workspace root, `doc list`, `doc search`, `decision list`, and `decision search` aggregate across the workspace subtree, while `doc view` and `decision view` resolve unique IDs automatically.
- Use `devkit doc create "New Guide" -p guides` to create a document in a docs subdirectory. The command prints the saved project-relative path, such as `devkit/docs/guides/New-Guide.md`.
- Use `devkit doc edit doc-1 --content "Updated markdown"` to replace document content. Blank replacements are refused. To erase the whole body, use `devkit doc edit doc-1 --clear-content` without `--content`. Add `--title`, `-l/--label`, `--add-label`, `--remove-label`, `--clear-labels`, or `-p/--path` to update metadata or move the document while preserving omitted fields.
- Documents and decisions use the `id` in their YAML header. Filenames may include an old ID or no ID at all. You can rename a file while keeping its ID. Changing its title in DevKit keeps the existing filename.
- Run `devkit doc exclude ./README.md` or `devkit doc exclude doc-1` to set `exclude-from-devkit: true` in the YAML header. This hides the file from Docs and search and skips automatic ID assignment. Existing IDs stay reserved. Add `--undo` to remove the flag. Any filename works.
- Use `devkit doc adopt ./guides/README.md` to assign a `doc-N` ID in place. To review a collection, run `devkit doc adopt --all` and repeat it with `--confirm` and the printed revision. A change to the selection or file contents requires a fresh preview.
- Confirmation enables `autoAssignDocumentIds`. New projects without existing unnumbered documents start with it on. The interactive terminal and browser assign IDs in the open project after a file settles. Lists, search, `--watch` and exports leave pending files unchanged. An invalid ID or damaged header needs manual review. Use `devkit config set autoAssignDocumentIds false` to disable automatic assignment.
- Use `devkit doc search "query"` to search documents. Open a result with its ID (`devkit doc view doc-1`) or file selector (`devkit doc view ./guides/README.md`). Use `--limit <number>` to cap results, or `--json` for structured output. In `devkit search "query" --type document --json`, an ordinary Markdown file has `kind: "file"`, a null `id`, a project-relative `path`, and a `selector` you can pass to `doc view` or `doc edit`.
- Use `devkit doc archive doc-1` to archive a document you no longer need. Its file moves unchanged to the same relative path under `devkit/archive/docs/`, and its ID stays reserved, so no new document receives it. An archived document leaves `devkit doc list` (use `--archived` to list archived docs) and search, stays viewable with `devkit doc view <docId>`, and is read-only: `devkit doc edit` on it fails until it is restored. Archiving changes no task. The command prints the tasks and drafts whose documentation list names the moved file, so you can update them.
- Use `devkit doc restore doc-1` to bring an archived document back. Its file moves unchanged to the same relative path under `devkit/docs/`, and it keeps its ID and can be edited again. A file already at that path is never replaced.
- Removing a document takes two steps: `devkit doc archive doc-1`, then `devkit doc delete doc-1`. Delete works only on an archived document and asks no question. It removes the file from `devkit/archive/docs/` (a file that is a symbolic link is removed as a link) and releases the ID once no other file and no committed file on any branch uses the number. Delete also removes the document from the `documentation` and `references` of the tasks and drafts that name it, by its ID or by its archive path or the path it had before it was archived, and prints them. In a workspace it does the same in the other projects, for entries that name it with its project (`api::doc-1`). Links written in task bodies stay as they are.
- Document paths are always relative to the docs directory. Absolute paths, hidden folders and traversal segments such as `..` are rejected.

## Task Management

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create task | `devkit task create "Add OAuth System"`                    |
| Create with description | `devkit task create "Feature" -d "Add authentication system"` |
| Create with assignee | `devkit task create "Feature" -a @sara`           |
| Create with status | `devkit task create "Feature" -s "In Progress"`    |
| Create with labels | `devkit task create "Feature" -l auth,backend`     |
| Create with priority | `devkit task create "Feature" --priority high`     |
| Create with type | `devkit task create "Feature" --type bug` |
| Create with due date | `devkit task create "Feature" --due-date 2026-08-10` |
| Create with ordinal | `devkit task create "Feature" --ordinal 100` |
| Create with plan | `devkit task create "Feature" --plan "1. Research\n2. Implement"`     |
| Create with AC | `devkit task create "Feature" --ac "Must work" --ac "Must be tested"` |
| Add DoD items on create | `devkit task create "Feature" --dod "Run tests"` |
| Create without DoD defaults | `devkit task create "Feature" --no-dod-defaults` |
| Create with notes | `devkit task create "Feature" --notes "Started initial research"` |
| Create with final summary | `devkit task create "Feature" --final-summary "Completion summary"` |
| Create with deps | `devkit task create "Feature" --dep task-1,task-2` |
| Create with refs | `devkit task create "Feature" --ref https://docs.example.com --ref src/api.ts` |
| Create with docs | `devkit task create "Feature" --doc doc-1 --doc docs/spec.md` |
| Create with decisions | `devkit task create "Feature" --decision decision-1` |
| Create sub task | `devkit task create -p 14 "Add Login with Google"`|
| Create (all options) | `devkit task create "Feature" -d "Description" -a @sara -s "To Do" -l auth --priority high --ac "Must work" --notes "Initial setup done" --dep task-1 --ref src/api.ts --doc docs/spec.md -p 14` |
| List tasks  | `devkit task list [-s <status>] [-a <assignee>] [-p <parent>] [--labels <labels>] [--search <query>] [--limit <n>]` |
| List filtered | `devkit task list --labels frontend,bug --search "login" --limit 10 --plain` |
| List in windows | `devkit task list --max-count 20 --skip 20 --plain` |
| Count tasks | `devkit task list --status "To Do" --count` |
| List as JSON | `devkit task list --status "To Do" --json` |
| Watch as plain text or JSON | `devkit task list --plain --watch` / `devkit task list --json --watch` |
| List by parent | `devkit task list --parent 42` or `devkit task list -p task-42` |
| List completed | `devkit task list --completed --plain` |
| List archived | `devkit task list --archived --plain` |
| View detail | `devkit task 7` (interactive UI, press 'E' to edit in editor) |
| View (AI mode) | `devkit task 7 --plain`                           |
| View as JSON | `devkit task 7 --json` |
| Replace assignees and labels | `devkit task edit 7 -a @sara -l auth,backend` |
| Clear assignees | `devkit task edit 7 --clear-assignees` |
| Replace documentation | `devkit task edit 7 --doc docs/spec.md --doc docs/api.md` |
| Add documentation | `devkit task edit 7 --add-doc docs/spec.md --add-doc docs/api.md` |
| Remove documentation | `devkit task edit 7 --remove-doc docs/spec.md` |
| Clear documentation | `devkit task edit 7 --clear-docs` |
| Replace, add, remove or clear decisions | `devkit task edit 7 --decision decision-1` / `--add-decision decision-2` / `--remove-decision decision-1` / `--clear-decisions` |
| Edit references | `devkit task edit 7 --add-ref src/api.ts` / `--remove-ref src/old.ts` / `--clear-refs` |
| Add a modified file | `devkit task edit 7 --add-modified-file src/api.ts` |
| Replace modified files | `devkit task edit 7 --modified-file src/api.ts --modified-file src/app/cli.ts` |
| Replace plan | `devkit task edit 7 --plan "Implementation approach"`    |
| Append plan | `devkit task edit 7 --append-plan "Verify on staging"` |
| Add AC      | `devkit task edit 7 --ac "New criterion" --ac "Another one"` |
| Add DoD     | `devkit task edit 7 --dod "Ship notes"` |
| Remove AC   | `devkit task edit 7 --remove-ac 2` (removes AC #2)      |
| Remove multiple ACs | `devkit task edit 7 --remove-ac 2 --remove-ac 4` (removes AC #2 and #4) |
| Check AC    | `devkit task edit 7 --check-ac 1` (marks AC #1 as done) |
| Check DoD   | `devkit task edit 7 --check-dod 1` (marks DoD #1 as done) |
| Check multiple ACs | `devkit task edit 7 --check-ac 1,3` or `devkit task edit 7 --check-ac 1 --check-ac 3` |
| Check multiple DoD items | `devkit task edit 7 --check-dod 1,3` or `devkit task edit 7 --check-dod 1 --check-dod 3` |
| Uncheck AC  | `devkit task edit 7 --uncheck-ac 3` (marks AC #3 as not done) |
| Uncheck DoD | `devkit task edit 7 --uncheck-dod 3` (marks DoD #3 as not done) |
| Mixed AC operations | `devkit task edit 7 --check-ac 1 --uncheck-ac 2 --remove-ac 4` |
| Mixed DoD operations | `devkit task edit 7 --check-dod 1 --uncheck-dod 2 --remove-dod 4` |
| Replace notes | `devkit task edit 7 --notes "Completed X, working on Y"` |
| Append notes | `devkit task edit 7 --append-notes "New findings"` |
| Add comment | `devkit task edit 7 --comment "Reviewed the export sample" --author @sara` |
| Ask about this task | `devkit task ask 7 "Which columns should this export include?" --author @sam` |
| Keep the choice in Questions and Answers | `devkit task answer 7 1 "Order ID and total." --author @sara` |
| Find tasks needing feedback | `devkit task list --needs-feedback --plain` |
| Replace final summary | `devkit task edit 7 --final-summary "Completion summary"` |
| Append final summary | `devkit task edit 7 --append-final-summary "More details"` |
| Clear final summary | `devkit task edit 7 --clear-final-summary` |
| Add deps    | `devkit task edit 7 --add-dep task-3`     |
| Replace deps | `devkit task edit 7 --dep task-1 --dep task-2` |
| Set due date | `devkit task edit 7 --due-date 2026-08-10` |
| Clear due date | `devkit task edit 7 --clear-due-date` |
| Archive     | `devkit task archive 7` (move finished tasks to `devkit/completed/` and unfinished tasks to `devkit/archive/tasks/`) |
| Restore     | `devkit task restore 7` (move a completed or archived task back to the board) |
| Delete      | `devkit task delete 7 [--force]` (permanently remove an archived task, requiring `--force` for `devkit/completed/`, and release its ID once no other branch or worktree still holds the task) |

On `task edit`, `draft edit` and `doc edit`, a plain flag (`--label`, `--dep`, `--ref`, `--doc`, `--decision`, `--modified-file`) replaces the whole list. Supply comma-separated values or repeat the flag. Use `--add-*` and `--remove-*` for individual entries, or `--clear-*` to empty a list. A blank list flag rejects the entire edit, even across multiple tasks. You can add and remove entries together. Keep those changes separate from replacing or clearing the same list. On `task create`, `draft create`, `doc create` and `doc adopt`, the plain flag sets the list.

For assignees, `-a` replaces the whole list and `--clear-assignees` removes everyone. On task or draft creation, `-a ""` overrides the configured default and leaves the record unassigned. For checklists, `--ac` and `--dod` append items, which you can edit by number. `--acceptance-criteria` replaces all criteria and `--clear-ac` removes them. Comments are an append-only log written with `--comment`.

`devkit task edit 7 --title "New title"` updates the Markdown title and renames the file to match. Its ID and creation time stay the same, so dependencies and links by ID keep working. Use `devkit task view 7 --plain` to see the path, or read `.task.path` from `devkit task view 7 --json`.

Copies of a task, document or decision on different branches count as one record when they share Git history, or when they have the same ID and the same creation time to the second. A squash merge or an amended commit that also edits the file therefore keeps one record. Two separate creations or two files claiming one ID in one checkout can make a lookup ambiguous. Use `devkit doctor` to locate the files. Check each branch before choosing what to repair.

The last configured status marks a task as finished. DevKit checks acceptance criteria and Definition of Done items after applying the other changes in the same command. For example, `devkit task edit 7 --check-ac 1,3 --check-dod 2 -s Done` succeeds if those are the last open items and Done is the final status. A refused edit leaves that task unchanged. A batch still applies to eligible tasks.

To finish deliberately with open items, add `--force` to `task edit`, `task create`, or `draft promote`. The open items stay unchecked. Interactive editors, forms and boards ask for confirmation. A task created in the final status starts with the project's Definition of Done defaults unchecked, so `task create` needs `--force` too unless you pass `--no-dod-defaults`.

During periodic cleanup, Archive moves finished tasks to `devkit/completed/` (`devkit task list --completed`); Archive also moves unfinished canceled, parked, or invalid work to `devkit/archive/tasks/` (`devkit task list --archived`) at any time. Both keep the task ID, its record, and every dependency and reference to it. Off-board tasks stay readable with `devkit task view`, where the status line ends in `(archived)`, and they are read-only. A dependency on an off-board task counts as satisfied only when that task is in the final status.

`devkit task restore` moves a task from `devkit/completed/` or `devkit/archive/tasks/` back to the board with the same ID and the status it had. Off-board tasks cannot be edited: `devkit task edit` on one fails and names the restore command, so restore the task first.

Deleting a task takes two steps: move it off the board with `devkit task archive`, then run `devkit task delete`. Unfinished tasks in `devkit/archive/tasks/` delete without a prompt, while completed records in `devkit/completed/` require `--force` so completed project history is not erased accidentally. Delete permanently removes the file and releases its ID once no other branch or worktree still holds the task, so a later task can receive it. It removes the dependencies and references other tasks and drafts hold to the deleted task and prints the tasks and drafts it changed. A task that is still on the board is not deleted, and neither is a task whose subtasks still exist, as tasks or as drafts.

If two records claim one task ID, `devkit doctor` reports the pair and `--fix` gives one of them a new ID; a task on the board keeps its ID over a completed or archived one.

A task file can become unreadable, for example when a Git merge leaves conflict markers in its header. `task list` and `search` still show the other tasks and name the file in a warning on stderr. `task view` and `task edit` with its ID say why the file cannot be read. `devkit doctor` lists every unreadable task file with the reason. Repair these files by hand. Until then, `devkit doctor --fix` does not rename duplicate tasks, because an unreadable file may already use the new ID.

### Workflow history

Task history is optional. When present, every `field_updated_at` value and every `workflow_history` entry's `at` must be a UTC timestamp such as `2026-01-02T03:04:05Z`. A calendar date alone does not identify a change. DevKit refuses edits if a timestamp is invalid. Check the reported field against the original record or a backup before correcting it and retrying the edit.

Each task file records how its status and checkboxes changed in the `workflow_history` frontmatter list, oldest first. Every DevKit command that creates the task, promotes a draft, changes the status, checks or unchecks items, or demotes the task to a draft adds one entry, whether it runs from the CLI, the terminal UI and its editor, or the browser. An entry has the time `at` (UTC, to the second), `from` and `status` for a status change, and `checked` and `unchecked` with the numbers of acceptance criteria (`ac`) and Definition of Done items (`dod`). A created task or a promoted draft starts with an entry that has a `status` and no `from`. Changes made to a draft are not recorded, including boxes checked by the command that promotes it; they are part of the starting state. A demotion records `status: Draft`.

Use `--author <name>` with `task create`, `task edit`, `task demote`, `draft edit` or `draft promote` to label a workflow entry or comment. For example, `devkit task edit 7 -s "In Progress" --comment "Reopened after review" --author @reviewer` labels both. Names are self-reported. DevKit never infers a name from the assignee, Git or the machine account. Omitting the flag leaves the entry unlabeled. A command that changes nothing adds no entry. Changes to other fields, added, removed or reworded checklist items, and archiving, restoring or deleting a task are not recorded. Hand edits to the file are not recorded either; the `from` of the next status entry shows the gap. A history is complete since the task entered the board when its first entry has a `status` and no `from`. A task created before DevKit recorded history has no such first entry, and DevKit does not reconstruct what is missing.

A checklist number is the item's number in the list as that command saved it. A later removal renumbers the list, so an older number can point at a different item.

`devkit task view 7 --plain` lists the entries under `Workflow History`, and `devkit task view 7 --json` returns them as `workflowHistory`. When a task has copies on several branches, task view shows the entries of every copy once, ordered by time. An edit adds its entry only to the file in the selected checkout.

### Task list order

Use `devkit task list --sort newest` for descending creation time or `--sort due-date` for earliest dates first. Missing dates come last. Choose **Sort by** in the Browser or press **Z** in the terminal list or Kanban. Choices are local to the project or workspace and view. Manual order and task files remain unchanged.

Without `--sort`, `task list` orders tasks by ordinal, then priority, then ID: tasks that have an ordinal come first, lowest ordinal first, and priorities rank in the configured order. `--sort priority`, `--sort id`, and `--sort ordinal` order by that field and then by ID. Plain output groups the ordered tasks by status in the configured status order, except that `--sort priority` prints one flat list; `--json` returns the ordered tasks as one flat array. The interactive list shows the same tasks in the same order and status groups as `--plain` for the same options.

### Paging long lists

In plain text, `task list`, `search`, `draft list`, `milestone list`, `doc list`, `doc search`, `decision list`, and `decision search` print 50 items per page by default; `--json` returns all matching items unless `--max-count <n>` or `--skip <n>` is passed. `--max-count <n>` prints at most `n` items and `--skip <n>` leaves out the first `n`, as in `git log`. Both apply after filtering, sorting, and `--limit`. `task list` takes the window from the sorted list, so `--plain` and `--json` select the same tasks; plain output then groups only those tasks by status, as it does for `--limit`, unless `--sort priority` prints one flat list. The other lists take the window in the order their output prints: plain `search` prints tasks, then documents, then decisions, and `milestone list` prints active milestones before completed ones. Each list has a stable order: tasks, drafts, and decisions break ties by ID, documents sort by title and then path, search results by score and then corpus order, and milestones follow their files and then the tasks that name them. So consecutive windows of an unchanged devkit neither overlap nor leave items out. With `--json`, `search` windows its results in relevance order, so read all windows of a search in one output mode. The options print text instead of opening an interactive view.

Output cut by a window ends with the shown range, the total, and the command that prints the following items:

```text
Showing 21-40 of 57 items. Next: devkit task list --status 'To Do' --max-count 20 --skip 40
```

The last window has no `Next:` part, and a `--skip` past the end prints only `Showing 0 of 57 items.` Output that is not cut has no footer. `--count` prints only the number of items the same command would list, as `grep --count` does; it cannot be combined with `--json`. There are no short forms because `-m` already means `--milestone`. `--limit` keeps its behavior: it silently shortens the list before any window applies.

Task comments are append-only discussion entries with optional author labels. Use comments for collaboration notes, implementation notes for execution progress, and the final summary for PR-ready completion notes. Comment bodies may contain Markdown, but standalone `---` lines are reserved as comment delimiters.

Task and milestone due dates are calendar days stored as `YYYY-MM-DD`. Use a plain date such as `2026-08-10`; a due date carries no time and no timezone.

### Stable JSON output

Use `--json` when a script or integration needs structured output:

```bash
devkit task list --status "To Do" --json | jq '.tasks[] | .id'
devkit task view BACK-7 --json | jq '.task.acceptanceCriteria'
devkit task BACK-7 --json
devkit search "authentication" --json | jq '.results[] | [.type, .data.id]'
```

Use `devkit task list --json --watch` to receive the full matching list immediately, then a full replacement whenever its JSON result changes. Every response uses exactly the same fields, envelope, indentation, and trailing newline as `task list --json`. Read successive complete JSON values, not individual lines or the whole stream as one document. For example:

```bash
devkit task list --json --watch | jq --unbuffered -c '.tasks'
```

Each response replaces the previous list, including an empty `tasks` array. The watch uses the same branch scope, filters, sorting and limits as the initial command. It follows file changes, branch switches and changes to workspace membership. Changes to dependencies and configuration can affect the result. Unchanged results are suppressed and rapid updates may be combined. Restart the command for a new full list.

`--watch` requires `--plain` or `--json`. Stop it with Ctrl+C or terminate the process; closing the output pipe also stops it. It also ends when the process that started it ends. A failure after earlier responses writes a diagnostic to stderr and exits nonzero without emitting a replacement for that failed read.

Each successful JSON response is one pretty-printed JSON document followed by a newline. The top-level contract is versioned and identifies the command result:

| Command | Envelope |
|---------|----------|
| `task list --json` | `{ "schemaVersion": 3, "kind": "task-list", "tasks": [...] }` |
| `task view <id> --json` and `task <id> --json` | `{ "schemaVersion": 3, "kind": "task-view", "task": {...} }` |
| `task flow --json` | `{ "schemaVersion": 3, "kind": "task-flow", "projects": [...] }` |
| `draft list --json` | `{ "schemaVersion": 3, "kind": "draft-list", "drafts": [...] }` |
| `milestone list --json` | `{ "schemaVersion": 3, "kind": "milestone-list", "milestones": [...] }` |
| `doc list --json` | `{ "schemaVersion": 3, "kind": "document-list", "documents": [...] }` |
| `doc view <id> --json` | `{ "schemaVersion": 3, "kind": "document-view", "document": {...} }` |
| `doc search <query> --json` | `{ "schemaVersion": 3, "kind": "document-search", "results": [...] }` |
| `decision list --json` | `{ "schemaVersion": 3, "kind": "decision-list", "decisions": [...] }` |
| `decision view <id> --json` | `{ "schemaVersion": 3, "kind": "decision-view", "decision": {...} }` |
| `decision search <query> --json` | `{ "schemaVersion": 3, "kind": "decision-search", "results": [...] }` |
| `search [query] --json` | `{ "schemaVersion": 3, "kind": "search", "results": [...] }` |
| `statistics --json` | `{ "schemaVersion": 3, "kind": "statistics", ... }` |
| `workspace list --json` | `{ "schemaVersion": 3, "kind": "workspace-list", "projects": [...] }` |

Milestone lists include `id`, `title`, and `dueDate` (`YYYY-MM-DD` or `null`). Current milestones also include `total`, `doneCount`, `progress`, and `isCompleted`. The last configured status counts as done. Progress is the percentage of tasks done, rounded to the nearest integer. A milestone with no tasks has zero progress. A milestone is complete only when it has at least one task and all its tasks are done.

By default, `milestone list --json` lists active milestones. Add `--show-completed` to include completed milestones after them. Use `--archived` to list only archived milestones with just `id`, `title`, and `dueDate`.

A workspace milestone that is linked to milestones of projects also has `linkedMilestones`, and its counts include their tasks. Each linked milestone has `project`, `treePath`, `projectName`, the fields of a current milestone, `archived`, and its own `linkedMilestones` if it has links. A link that cannot be followed has only the project fields, `id`, and `error` with the reason. When the workspace cannot find the project, `project` and `projectName` show the tree path in the link. A workspace milestone with such a link is not complete.

Task lists and task search results include `id`, `title`, `status`, `archived`, `type`, `priority`, `assignees`, `reporter`, `labels`, `milestone`, `parentTaskId`, `acceptanceCriteriaCompleted`, `acceptanceCriteriaCount`, `dependencies`, `references`, `modifiedFiles`, `ordinal`, `createdAt`, `updatedAt`, `dueDate`, `isReady` and `isBlocked`. `archived` is `true` for a task in the archive, which is read-only, and `false` for a task on the board. `acceptanceCriteriaCompleted` counts checked acceptance criteria and `acceptanceCriteriaCount` counts all criteria. Both are `0` when the task has no acceptance criteria. `dependencies` contains the stored direct dependency IDs, or `[]` when none are recorded.

Task list, search and view compute two flags from all visible tasks, including dependencies hidden by filters. Draft lists omit both flags.

- `isReady` matches `task list --ready`. It is `true` for a task on the board with an unambiguous ID, in the first configured status, whose dependencies are all complete.
- `isBlocked` is `true` for an unfinished task on the board with an unfinished, missing or ambiguous dependency. A task in progress with no blockers has both flags set to `false`. Finished and archived tasks also have both flags set to `false`.

Task list, search and view include `openQuestionCount`, the number of unanswered questions on each task. The count is `0` when no questions are open. `needsFeedback` is `true` exactly when the count is greater than zero. Draft list entries omit both fields. Questions live in the task body and have no effect on status, assignee, or readiness.

Task view includes the same progress counts and `archived` alongside the full checklist and adds `path`, `description`, `dependencyGraph`, `readiness`, `references`, `documentation`, `modifiedFiles`, `subtasks`, `acceptanceCriteria`, `definitionOfDone`, `implementationPlan`, `implementationNotes`, `questions`, `comments`, `finalSummary`, and `workflowHistory`. `path` is relative to the project root. Checklist entries contain `index`, `text`, and `checked`. Comment and question entries contain `index`, `body`, `createdAt`, and `author`. Each question has an `answers` array in reply order. Each answer has a one-based `index`, `body`, `createdAt`, and `author`. An empty array means the question is open. A linked decision includes `decisionId` and `decisionAnswer`, the answer number. Workflow history entries contain `at`, `author` (self-reported, or `null`), `from`, `status`, `checked`, and `unchecked`; `checked` and `unchecked` each contain the `ac` and `dod` item numbers. See "Workflow history" for what each entry records.

Task view also carries `dependencyGraph`, a property of the task detail that is derived from the whole visible corpus at read time and never stored in the Markdown file. `task.dependencies` stays the task's own list of direct dependency IDs, unchanged. `task.dependencyGraph` contains `root` (the selected task's ID), `nodes`, and `edges`. Each edge is `{ "from": ..., "to": ... }` and always points from the task that declares the dependency to the task it depends on, so `to` blocks `from`. Each node contains `id`, `title`, `status`, `state`, `completed`, `dependencyDepth`, and `dependentDepth`. The two depths are the shortest hop counts from the root: `0` is the root itself, `1` is a direct relationship, anything higher is transitive, and `null` means the node is not reachable in that direction. Nodes are listed root first and then by task ID, edges by `from` and then `to`. See "Dependency Management" for what the graph covers and how it reports identities it cannot resolve.

In task view, `readiness` explains the top-level `isReady` and `isBlocked` fields. It contains `isReady`, `isBlocked`, `blockingDependencies` (dependencies that resolved to unfinished tasks), and `missingDependencies` (dependency IDs no single visible task claims). Both lists fail closed: an unknown or ambiguous dependency blocks instead of being treated as satisfied.

Search keeps relevance order and discriminates every result with `type` and `data`. Task data uses the compact task fields. Document data contains `id`, `title`, `path`, `labels`, `createdAt`, and `updatedAt`. Decision data contains `id`, `title`, `status`, and `date`. Search scores are not part of the public contract.

`task list`, `draft list`, `milestone list`, `search`, `doc list`, `doc search`, `decision list`, and `decision search` print the envelope from the table above, in a project and at a workspace root alike. At a workspace root, each entry is the entry the same command prints in the record's project, with `project`, `treePath`, and `projectName` added in front to name that project. Only a command run across a workspace adds these fields, so they mark a workspace result.

When `--max-count` or `--skip` cuts the result of any of these commands, the envelope also contains `total`, the number of items before the window, and `nextSkip`, the `--skip` value for the following items or `null` when none follow. Output that is not cut has neither field.

Absent scalar fields are `null`, and absent collections are `[]`. Date-only values remain `YYYY-MM-DD`; UTC date-times use RFC 3339. Internal fields, absolute paths, raw Markdown source objects, branch metadata, and search implementation details are not exposed.

`--json` and `--plain` are mutually exclusive. Explicit JSON mode is always noninteractive, including in a terminal. Without `--json`, existing interactive, explicit plain, and automatic non-TTY plain behavior is unchanged. One-shot errors leave stdout empty, write a concise message to stderr, and exit nonzero. Version 3 may gain backward-compatible fields, but removing, renaming, retyping, or changing documented field semantics requires a new `schemaVersion`.

### JSON schema 3

All JSON commands report `schemaVersion: 3`. Task questions expose `answers` in order. An empty array means the question is open. For a workspace result, `project` identifies the owner even when two projects use the same task ID.

Task details include `questions`, `workflowHistory`, `decisions`, `resolvedDecisions`, `decisionNotices` and `resolvedDocuments`. Decision details include `capabilities`, `lineage`, `referencedBy` and `sourceQuestion`. Look for `archived`, `sourceProject`, `sourceDecisionId` and `sourceDocumentId` on decisions and documents where applicable.

The Browser statistics API uses a separate schema. Read counts from `summary`, status and priority breakdowns from `distributions`, and recent tasks from `recentRefs`. The response declares `schemaVersion: 2`.

### Task and draft sections

DevKit reads structured fields between matching BEGIN and END lines. Headings in prose, code examples or other fields do not create fields. Review `devkit doctor` before choosing `devkit doctor --fix`. For unattended repair after review, add `--yes`. Ambiguous sections require a person to place the markers around the intended content. Agents should ask for that review and avoid editing records directly.

For example, keep a separate Verification heading outside the notes.

```markdown
## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Old notes
<!-- SECTION:NOTES:END -->

## Verification

Evidence to keep
```

Put the end marker after any headings that belong to the notes, or before a heading that starts a separate section.
Keep all existing content while adding the markers, then retry the edit. The other marker IDs are `DESCRIPTION`,
`PLAN`, and `FINAL_SUMMARY`.

### Multi-line input (description/plan/notes/comments/final summary)

The CLI preserves input literally — `\n` sequences are not auto-converted. Use one of the following forms (recommended order for AI agents):

**1. Repeat `--append-*` for each line (works in every shell, including Claude Code / Codex / agent sandboxes):**

```bash
devkit task edit 7 --notes "First line"
devkit task edit 7 --append-notes "Second line"
devkit task edit 7 --append-notes "Third line"
```

**2. Real newlines inside double quotes (single command):**

```bash
devkit task create "Feature" --desc "Line1
Line2

Final paragraph"
```

The same shape works for `--plan`, `--notes`, `--comment`, `--final-summary`, and the `--append-*` variants.

**3. Shell-specific shorthand (interactive shells only — rejected by tree-sitter-based agent sandboxes, see [#595](https://github.com/NguyenHien-8/devkit/issues)):**

- **Bash/Zsh (ANSI-C quoting)**

  ```bash
  devkit task edit 7 --notes $'Line1\nLine2'
  ```

- **POSIX sh (printf substitution)**

  ```bash
  devkit task create "Feature" --desc "$(printf 'Line1\nLine2\n\nFinal paragraph')"
  ```

- **PowerShell (backtick-n)**

  ```powershell
  devkit task create "Feature" --desc "Line1`nLine2`n`nFinal paragraph"
  ```

### Literal backticks in task text

When task text includes Markdown code spans, quote it so the shell passes the backticks literally. Unescaped backticks in double-quoted or unquoted arguments are command substitution in many shells, and DevKit cannot recover the original text after the shell has already executed it.

Use single-quoted CLI arguments for values that contain literal backticks:

```bash
devkit task create 'Document `devkit init` setup' \
  --ac 'Instructions mention `devkit init --defaults` literally'
```

If single quotes are not practical in your shell, escape each literal backtick before running the command. Do not rely on DevKit to sanitize accidental command output after substitution.

## Milestone Management

Milestones are managed through milestone files. Use CLI commands instead of editing milestone markdown directly so IDs, filenames, task references, and archive state stay consistent.

| Action | Example |
|--------|---------|
| List milestones | `devkit milestone list --plain` |
| Read milestone progress as JSON | `devkit milestone list --show-completed --json` |
| List completed milestones too | `devkit milestone list --show-completed --plain` |
| List archived milestones | `devkit milestone list --archived --plain` |
| Add milestone | `devkit milestone add "Release 1.0"` |
| Add with description | `devkit milestone add "Beta" --description "Beta scope"` |
| Add with due date | `devkit milestone add "Beta" --due-date 2026-08-10` |
| Rename and update tasks | `devkit milestone rename "Release 1.0" "Release 2.0"` |
| Set due date without renaming | `devkit milestone rename "Release 1.0" "Release 1.0" --due-date 2026-08-10` |
| Clear due date | `devkit milestone rename "Release 1.0" "Release 1.0" --clear-due-date` |
| Rename without task updates | `devkit milestone rename m-1 "Release 2.0" --no-update-tasks` |
| Archive and clear it from board tasks | `devkit milestone remove "Release 1.0"` |
| Archive and keep task values | `devkit milestone remove "Release 1.0" --task-handling keep` |
| Archive and reassign board tasks | `devkit milestone remove "Release 1.0" --task-handling reassign --reassign-to "Release 2.0"` |
| Archive; tasks keep the milestone | `devkit milestone archive m-1` |
| Restore archived milestone | `devkit milestone restore m-1` |
| Permanently delete archived milestone | `devkit milestone delete m-1` |
| Share a new milestone with projects | `devkit milestone add "Release 1.0" --link web,api` |
| Add projects to a workspace milestone | `devkit milestone link "Release 1.0" web api` |
| Remove projects from a workspace milestone | `devkit milestone unlink "Release 1.0" api` |

- `milestone archive` moves the milestone file to the archive. Tasks keep the milestone.
- `milestone remove` archives the same way and changes tasks on the board only. Completed and archived tasks and drafts keep the milestone. Task handling modes are `clear` (default), `keep`, and `reassign`. `--reassign-to` is required with `reassign` and must name an active milestone.
- `milestone restore` brings an archived milestone back. It does not undo task changes made by `remove`.
- `milestone delete` permanently deletes an archived milestone; it cannot be restored. It removes the milestone from the tasks and drafts that name it, by ID or title, and prints them.

### Milestones of a workspace

At a workspace root, `milestone list` reads every project. The other milestone commands work on the workspace's own milestones. Pass `--project <project>` to work on a project's milestones.

A workspace milestone can be linked to one milestone in each project. `milestone link` and `milestone add --link` use the project's active milestone with the same title or create one with the same title and due date. Tasks always use the milestone of their own project.

```text
Active milestones (2):
  [.] m-0: Release 1.0 (5/12 done, due 2027-01-15)
    [web] m-1: Release 1.0 (3/5 done, due 2027-01-15)
    [api] m-0: Release 1.0 (2/7 done, due 2027-01-20)
  [docs-site] m-0: Redesign (0/4 done)
```

- The progress of a workspace milestone counts its own tasks and those of its linked milestones, each task once. A linked milestone still counts after its project archives it.
- A link that cannot be followed, for example because the project folder is missing, stays in the list with the reason. The workspace milestone is not complete until the link works again or is removed. `milestone unlink` also removes the link to a project that left the workspace. Use the name that `devkit milestone list` shows in the folder of the workspace that has the milestone. When a project gets another place in the workspace, unlink its old name and link the project again.
- `milestone rename` on a workspace milestone also changes its linked milestones that still have the old title or the old due date. A title or date that a project changed itself stays. Archived linked milestones do not change.
- `milestone unlink` and archiving, restoring or deleting a workspace milestone change nothing in the projects.
- In each project, `task list -m` and `task flow -m` prefer the active milestone when a title is reused. Use the archived milestone's ID to select it. The same ID can occur in several projects.
- In a workspace, `task list -m` and `task flow -m` also read the tasks of the milestones that are linked to the one they find. They use the closest title only when no project has a milestone with exactly this ID or title.
- In the statistics of a workspace, the row of a milestone counts the tasks of its linked milestones too. Its forecast uses the pace of the projects these tasks are in.
- The links are stored only in the workspace milestone, as `project_milestones`. Each entry has the project's `treePath` in this workspace, as in `devkit workspace list --json`, and the milestone ID: `web::m-1` for the project in `./apps/web`, or `shop/web::m-1` for the project `web` of the nested workspace `shop`. New milestones have a `creation_key`. Links to them include that key after the number, as in `web::m-1#<creation_key>`. Older milestones and their links keep working without a key. Deleting a milestone releases its number. A new milestone with that number stays separate. Use `milestone unlink` and `milestone link` to choose a replacement.
- The Milestones tab of a workspace in the terminal UI shows the same list, and there you can also change the workspace's own milestones and their links. The Kanban of a workspace in the terminal UI (`devkit board`) and the page All tasks in the browser can filter and group tasks by these milestones. The board of one project counts only the tasks of that project. A rename in the browser or the terminal UI also changes linked milestones.

## Search

Find tasks, documents, and decisions across your entire devkit with fuzzy search:

| Action             | Example                                              |
|--------------------|------------------------------------------------------|
| Search all records | `devkit search "auth"`                        |
| Limit record types | `devkit search "auth" --type task,document` |
| Filter by status   | `devkit search "api" --status "In Progress"`   |
| Filter by priority | `devkit search "bug" --priority high`        |
| Filter by task type | `devkit search "crash" --task-type bug` |
| Filter by assignee | `devkit search "oauth" -a @sara` |
| Filter by labels   | `devkit search "auth" -l backend,security` |
| Combine filters    | `devkit search "web" --status "To Do" --priority medium -l frontend` |
| Plain text output  | `devkit search "feature" --plain` (for scripts/AI) |
| JSON output        | `devkit search "feature" --json` (for structured integrations) |
| Find by modified file | `devkit search --modified-file src/path.ts --plain` |
| Page results       | `devkit search "api" --max-count 20 --skip 20 --plain` |

**Search features:**
- **Fuzzy matching** -- finds "authentication" when searching for "auth"
- **Modified-file lookup** -- tasks can record project-root-relative modified files; find them later with `--modified-file`
- **Interactive filters** -- refine your search in real-time with the TUI
- **Live filtering** -- see results update as you type (no Enter needed)

## Draft Workflow

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create draft | `devkit draft create "Spike GraphQL" -d "Explore schema caching"` (or `devkit task create "Feature" --draft`) |
| List drafts | `devkit draft list` (add `--archived`, `--sort id`, `--plain`, or `--json`) |
| View draft  | `devkit draft view DRAFT-1 --plain` |
| Edit draft  | `devkit draft edit DRAFT-1 -t "Renamed draft" --ac "First check"` |
| Promote to task | `devkit draft promote DRAFT-1` |
| Demote task to draft | `devkit task demote <id>` |
| Archive draft | `devkit draft archive DRAFT-1` |
| Restore archived draft | `devkit draft restore DRAFT-1` |
| Delete archived draft | `devkit draft delete DRAFT-1` (removes the dependencies and references other tasks and drafts hold to it, and prints them) |

## Dependency Management

Manage task dependencies to express execution order:

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Add dependencies | `devkit task edit 7 --add-dep task-1 --add-dep task-2` |
| Remove a dependency | `devkit task edit 7 --remove-dep task-1` |
| Replace dependencies | `devkit task edit 7 --dep task-1,task-5,task-9` |
| Clear dependencies | `devkit task edit 7 --clear-deps` |
| Create with deps | `devkit task create "Feature" --dep task-1,task-2` |
| View dependencies | `devkit task 7` (shows dependencies in task view)  |
| Validate dependencies | Use task commands to automatically validate dependencies |

**Dependency Features:**
- **Automatic validation**: verifies that referenced dependency tasks exist
- **Flexible formats**: Use `task-1`, `1`, or comma-separated lists like `1,2,3`
- **Completion tracking**: See which dependencies are blocking task progress

### Dependency graph in task detail

Task detail shows the whole dependency context around the selected task, under `Dependency Graph`, directly above the description. It is derived and read-only, and it replaces the raw `Dependencies:` ID list in plain output: the graph names the same direct dependencies and resolves their titles, status, and everything behind them.

`devkit task view --plain` renders this layout, while `task create` and `task edit` print compact confirmations. `--json` is unaffected: `task.dependencies` remains the editable direct list alongside `task.dependencyGraph`.

```text
## Dependency Graph
Depends on (1 direct, 2 total):
└─ BACK-2 - Parser rewrite [In Progress]
   └─ BACK-1 - Token schema [completed]

Dependents (2 direct, 2 total):
├─ BACK-8 - Migration guide [To Do]
└─ BACK-9 - Release checklist [To Do]
```

- **Edge direction.** A dependency edge points from the task that declares it to the task it depends on, so the task it points at blocks the task it comes from.
- **Direct versus transitive.** `Depends on` lists everything the selected task transitively depends on; `Dependents` lists everything that transitively depends on it. Nesting shows the distance: the outermost entries are direct relationships and everything indented below them is transitive. The heading counts both, as `N direct, M total`.
- **Dependents.** "Dependents" means the tasks this one blocks. It is the reverse of the task's own dependency list, and nothing on it is editable from here; change it on the task that declares it.
- **Visibility.** A local task resolves its dependencies in this checkout, including the archive. For a task whose text comes from another branch, detail uses the commit or worktree that supplied that text. A dependency in the archive counts as complete only in the final status.
- **Cycles and repeats.** Every task appears once. A relationship that points back into the branch above it is marked `(cycle)`, and a task already shown elsewhere in the same section is marked `(shown above)` rather than being expanded again.
- **Unresolved identities.** `unknown task ID` means no visible task claims that ID. `ambiguous task ID` means more than one record claims it, so nothing is chosen. Neither is ever treated as satisfied, and the graph never traverses past one, so anything behind it is left out rather than reported as resolved. Diagnose and repair duplicate IDs with `devkit doctor` before trusting a graph that reports one.

## Board Operations

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Kanban board / 9-tab TUI | `devkit board` (interactive 9-tab terminal UI, press 'E' to edit in editor) |
| Export board | `devkit board export [file]` (exports Kanban board to markdown) |
| Export with version | `devkit board export --export-version "v1.1.0"` (includes version in export) |

## Statistics & Overview

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Project / workspace overview | `devkit overview` (opens the Overview tab in the interactive TUI) |
| Interactive statistics | `devkit statistics` (opens the Statistics tab in the interactive TUI) |
| Plain or JSON statistics | `devkit statistics --plain` / `devkit statistics --json` |
| Rolling day window | `devkit statistics --days 30 --plain` (1-3650 days or `all`) |
| Focused section & top N | `devkit statistics --section actions --max-count 5 --json` (`summary`, `actions`, `flow`, `portfolio`) |

## Web Interface

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Web interface | `devkit browser` (opens the web UI on `127.0.0.1:6420` by default) |
| Open the saved map without scanners | `devkit browser --no-scan` |
| Load session themes | `devkit browser --theme-file dark.theme.json --theme-file light.theme.json` |
| Web custom port | `devkit browser --port 8080 --no-open` |
| Static site export | `devkit browser export public/devkit` (or filter sections with `--tasks`, `--docs`, `--decisions`, `--milestones`) |

With default settings, the Web UI listens only on `127.0.0.1`; it is not reachable from other devices on the LAN or VPN.

To keep the Web UI running in the background with auto-start on boot, see [Running DevKit as a Service](../../devkit/docs/doc-003%20-%20Running-DevKit-Browser-as-a-Service.md).

## Documentation

Use docs for guidance people can reuse across tasks, such as how to add an export. If your team keeps documentation elsewhere, link the original with `devkit task edit 7 --add-doc docs/exports.md`.

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create doc | `devkit doc create "API Guidelines"` |
| Create with path | `devkit doc create "Setup Guide" -p guides/setup` |
| Create with labels | `devkit doc create "Architecture" -l guide,architecture` |
| Replace content | `devkit doc edit doc-1 --content "Updated markdown"` |
| Erase the entire body | `devkit doc edit doc-1 --clear-content` |
| Set title, replace labels and move | `devkit doc edit doc-1 --title "Setup Handbook" -l setup,runbook -p guides` |
| Adopt Markdown file | `devkit doc adopt "./guides/Team Handbook.md"` |
| Hide a document or show it again | `devkit doc exclude ./README.md` or `devkit doc exclude ./README.md --undo` |
| List docs | `devkit doc list` (add `--labels <labels>` to filter, `--archived` for archived docs, `--json` for structured output) |
| Search docs | `devkit doc search "architecture" --limit 5` |
| View doc | `devkit doc view doc-1` (add `--json` for structured output including backlinks) |
| View a Markdown file | `devkit doc view "./guides/Team Handbook.md" --plain` |
| Change its title | `devkit doc edit "./guides/Team Handbook.md" --title "Team operations"` |
| Promote / demote doc | `devkit doc promote doc-1 --project shop-fe` / `devkit doc demote doc-1` |
| Archive doc | `devkit doc archive doc-1` (move the document to `devkit/archive/docs/`; its ID stays reserved and it becomes read-only) |
| Restore doc | `devkit doc restore doc-1` (move an archived document back to `devkit/docs/` with the same ID) |
| Delete doc | `devkit doc delete doc-1` (archived documents only; no prompt; removes the file, releases the ID, and removes the document from the tasks and drafts that name it, printing them) |

Document and decision updates automatically keep unknown top-level YAML frontmatter keys, including their written values and comments. No configuration is needed. If preserving a YAML reference would break it or prevent applying a change to a DevKit-owned field, the save fails with a clear error and leaves the file and path unchanged. For example, `owner: *name` refers to the value marked with `&name`; edit that reference or its anchor in the file before trying again.

## Decisions

Reserve decision records for project choices that guide future work. Keep choices about one task in its Questions and Answers. Only promote an answer that sets a broader rule. For example, if the answer to question 2 covers every export, `devkit task promote-answer 7 2 --title "Use UTC for all exports"` links the proposed decision to that answer. Each `task answer` appends a reply. The first reply clears the question from `--needs-feedback`. When several answers exist, choose the one to promote, for example `devkit task promote-answer 7 2 --answer 2` for Q2, A2. A question links to one decision. Later replies keep that link.

Mark decisions accepted only after approval. If your team already keeps project decisions elsewhere, link those records with `--add-doc`. Use `--add-decision` for DevKit decision IDs.

| Action      | Example                                              |
|-------------|------------------------------------------------------|
| Create decision | `devkit decision create "Use PostgreSQL for primary database"` |
| Create with content | `devkit decision create "Use PostgreSQL" --context "Need transactions" --decision "Use PostgreSQL" --consequences "Run backups" --alternatives "SQLite"` |
| Create with status | `devkit decision create "Migrate to TypeScript" -s proposed` |
| View decision | `devkit decision view decision-1 --plain` (also reads archived decisions); use `--json` for versioned JSON |
| Replace sections or title | `devkit decision edit decision-1 -t "Revised choice" --context "New context" --alternatives ""` |
| Change status | `devkit decision accept decision-1` / `devkit decision reject decision-1` / `devkit decision edit decision-1 -s superseded` |
| Supersede decision | `devkit decision supersede decision-1 "New approach" --decision "Use SQLite"` or `devkit decision supersede decision-1 --with decision-2` |
| Search decisions | `devkit decision search "postgres" --limit 5` |
| Set replacement | `devkit decision edit decision-1 --superseded-by decision-2` (does not change status; combine with `-s superseded` if needed) |
| Clear replacement | `devkit decision edit decision-1 --superseded-by ""` |
| Archive decision | `devkit decision archive decision-1` (move the decision to `devkit/archive/decisions/`; its ID stays reserved and it becomes read-only) |
| Restore decision | `devkit decision restore decision-1` (move an archived decision back to `devkit/decisions/` with the same ID) |
| Delete decision | `devkit decision delete decision-1` (archived decisions only; no prompt; removes the file, releases the ID, and removes the decision from the tasks, drafts and decisions that name it, printing them) |

The four section flags replace content; an empty value clears that section and omitted flags keep existing content. Multi-line values need real newlines; in bash/zsh, use `--context $'First line\nSecond line'`. A literal `\n` stays literal. Decision saves preserve text outside Context, Decision, Consequences and Alternatives, including unknown sections. Changes set `updated_date`; an unchanged save keeps it. `superseded_by` names one existing decision and cannot refer to itself. Omitted links survive later edits; `decision list --plain` and `--json` show the replacement. The first save wraps existing sections in marker comments without moving them. Duplicate known headings are refused because the target section is unclear. Keep reserved section marker lines out of section input. When auto-commit is enabled, a decision stored outside the Git repository is refused before writing; disable auto-commit to edit that file.

- Use `devkit decision archive decision-1` to archive a decision that is no longer wanted. Its file moves unchanged, under the same name, to `devkit/archive/decisions/`, and its ID stays reserved, so no new decision receives it. An archived decision leaves `devkit decision list` and search and is read-only until it is restored. Read it with `devkit decision view decision-1 --plain` or `--json`; restore it before editing. Archiving changes no task: the command prints the tasks and drafts whose documentation list names the moved file.
- Use `devkit decision restore decision-1` to bring an archived decision back to `devkit/decisions/` with the same ID. A file of that name already there is never replaced.
- Removing a decision takes two steps: `devkit decision archive decision-1`, then `devkit decision delete decision-1`. Delete works only on an archived decision and asks no question. It removes the file from `devkit/archive/decisions/` (a file that is a symbolic link is removed as a link) and releases the ID once no other file and no committed file on any branch uses the number. Delete also removes the decision from the `decisions`, `documentation` and `references` of the tasks and drafts that name it, by its ID or by its archive path or the path it had before it was archived, and from the `superseded_by` of decisions it replaced, which keep their status; it prints them. In a workspace it does the same in the other projects, for entries that name it with its project (`api::decision-1`). Links written in bodies and the `Decision:` line of an answered question stay as they are.

## Instructions & Agent Guides

| Action                                          | Example                                              |
|-------------------------------------------------|------------------------------------------------------|
| Open the local CLI documentation entry point | `devkit` |
| Open or print shipped human guides | `devkit instructions` / `devkit instructions authoring --plain` |
| Print the context-aware agent router and guide table | `devkit agent-instructions` |
| Read a named agent workflow guide | `devkit agent-instructions task-execution` (`task-creation`, `task-finalization`, `records`) |
| Refresh `AGENTS.md` (and `CLAUDE.md` when present) | `devkit init` |

## Maintenance

| Action      | Example                                                                                      |
|-------------|----------------------------------------------------------------------------------------------|
| Diagnose duplicate IDs & defects | `devkit doctor` (includes completed and archived records; add `--fix` to repair duplicate IDs) |
| Cleanup done tasks | `devkit cleanup` (move old finished tasks to Completed, `devkit/completed/`; asks for an age, so its input and its output must both be an interactive terminal) |

Full help: `devkit --help`

---

## Sharing & Export

### Board Export

Export your Kanban board to a clean, shareable markdown file:

```bash
# Export to default DevKit file
devkit board export

# Export to custom file
devkit board export project-status.md

# Force overwrite existing file
devkit board export --force

# Export to README.md with board markers
devkit board export --readme

# Include a custom version string in the export
devkit board export --export-version "v1.2.3"
devkit board export --readme --export-version "Release 2024.12.1-beta"
```

Perfect for sharing project status, creating reports, or storing snapshots in version control.

### Browser Static Export

Export a read-only static web bundle of your active tasks, documents, decisions, and milestones (drafts and archived records are excluded):

```bash
# Export all four sections
devkit browser export public/devkit

# Export only selected sections
devkit browser export public/devkit --tasks --milestones

# Publish Browser and Architecture from one commit into dedicated sibling directories
revision=$(git rev-parse HEAD)
devkit architecture export site/architecture/auto --revision "$revision"
devkit browser export site/devkit --revision "$revision" --architecture-map ../architecture/auto/

# Publish the root, a registered parent and its child, including active drafts
devkit browser export site/team --revision "$revision" --include-project app lib --tasks --docs --drafts
```

Use an empty output directory or a previous unmodified pinned export. A pinned export reads only committed DevKit records under the project in that Git tree. Include every parent of a selected project by registry ID. A separate checkout or external data root outside the commit cannot be published under that SHA. Omitting `--revision` produces a local preview that can include changes from worktrees. Check the selected Markdown, comments, attachments and any map source excerpts before making them public.

Serve the site over HTTPS or localhost. The Projects page at `#/projects` shows counts only for included sections. Each project has its own links, for example `#/projects/lib/tasks/TASK-1`. The reviewer checks `publication.json` while visible and verifies changed releases before navigating. Keep the relative directory structure and publish the complete output together. A standalone Architecture export retains its own watch behavior.

---

## Shell Tab Completion

DevKit can install tab completion for bash, zsh, fish, and PowerShell.

**Quick Installation:**
```bash
# Auto-detect and install for your current shell
devkit completion install

# Or specify shell explicitly
devkit completion install --shell bash
devkit completion install --shell zsh
devkit completion install --shell fish
devkit completion install --shell pwsh
```

**What you get:**
- Command completion: `devkit <TAB>` → shows all commands
- Dynamic task IDs: `devkit task edit <TAB>` → shows actual task IDs from your devkit
- Smart flags: `--status <TAB>` → shows configured status values
- Context-aware suggestions for priorities, labels, and assignees

Full documentation: See [completions/README.md](../../completions/README.md) for detailed installation instructions, troubleshooting, and examples.

## Opening a previous view

Opening Architecture loads the saved model. Open a project to [preview and apply scanner changes](../architecture/README.md#review-a-scan). Use `devkit architecture scan --preview` to review from the CLI or `devkit architecture scan` to apply. `--no-scan` disables scans, source watching and scanner plugin management for this browser session. The saved map remains available. Linked maps and combined views can only access registered projects. Theme paths resolve from the launch directory.

A fresh visit to the Browser root restores the last valid page and filters for that root. Direct links take precedence. If no project is selected, choose **Open last** in Projects or confirm the terminal prompt when the last root is within the allowed directories. A removed project must be selected again.

For scripts, `devkit config get statuses --json` returns a `config-value` envelope with `key` and `value`. `devkit config list --json` returns `config-list` with `config`. Both use `schemaVersion: 3`, preserve arrays, numbers and booleans, and represent unset optional values as `null`. Unknown keys exit nonzero.
