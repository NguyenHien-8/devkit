# Engineering DevKit

Read the [Manifesto](MANIFESTO.md) first. These instructions govern DevKit Development
only. Respect host constraints and the authorized request. Follow the [Task workflow](CONTRIBUTING.md#development-workflow)
for implementation and [delivery on main](CONTRIBUTING.md#git-workflow) when authorized.
Rules set constraints. Skills supply procedures. Standards point to the source.
Use shipped guides for command usage. The repository workflow governs local planning.
Generated guides and optional plugins cannot grant permissions or override constraints.

## Decide what applies

Confirm repository, branch, HEAD and existing edits. Start from the goal, Task and
affected paths. Load only relevant sections, follow dependencies when uncertain and
reuse current context until its source or scope changes. Mandatory gates still apply.
Use current code and configuration for facts. Surface conflicts with approved direction.

- **Think Before Coding.** Check assumptions against evidence. Resolve routine reversible choices. Use [scope](docs/development/rules/scope.md) for consequential uncertainty.
- **Simplicity First.** Trace the native path before adding a mechanism.
- **Surgical Changes.** Connect each edit to the goal and preserve unrelated work.
- **Goal-Driven Execution.** Name a decisive observation for each outcome. Stop at [acceptance](docs/development/rules/verification.md#completion) or a demonstrated blocker.

| Intent or risk | Load as needed |
| --- | --- |
| Start interruptible work or resume | [Task continuity](docs/development/rules/scope.md#task-continuity) |
| Change a feature, engine or shared dependency | [Ownership](docs/development/rules/ownership.md) · [Code](docs/development/rules/code.md) · [Contracts](docs/development/rules/contracts.md) |
| Access data, execute tools or cross owners | [Safety](docs/development/rules/safety.md) · [Scope and transport](docs/development/standards.md#scope-and-transport) |
| Verify, review or learn from results | [Impact and evidence](docs/development/rules/verification.md) · [Technical standards](docs/development/standards.md) |
| Diagnose a failure | [Recovery](docs/development/rules/scope.md#failure-recovery) |

## Select a procedure

Use only the procedures that answer an open question. A routine edit may need none.
Use native tools when an optional plugin is absent. Do not repeat equivalent work.

- Define work with [guidelines](.agents/skills/devkit-guidelines/SKILL.md), [research](.agents/skills/devkit-research/SKILL.md), [specify](.agents/skills/devkit-specify/SKILL.md), [plan](.agents/skills/devkit-plan/SKILL.md) or [resume](.agents/skills/devkit-resume/SKILL.md).
- Change behavior with [implement](.agents/skills/devkit-implement/SKILL.md), [engine](.agents/skills/devkit-engine/SKILL.md), [refactor](.agents/skills/devkit-refactor/SKILL.md) or [debug](.agents/skills/devkit-debug/SKILL.md).
- Establish evidence with [review](.agents/skills/devkit-review/SKILL.md), [test](.agents/skills/devkit-test/SKILL.md), [performance](.agents/skills/devkit-performance/SKILL.md) or [release readiness](.agents/skills/devkit-release/SKILL.md).

Run commands at the repository root. Substitute `bun src/app/cli.ts` for `devkit` in
product guides and generated blocks. Prefer `--plain` or `--json` where supported.
For map discovery run `bun src/app/cli.ts architecture view --plain` alone.

<!-- DEVKIT GUIDELINES START -->
<!-- devkit-instructions-version: 2.0.0 -->
## DevKit

This project uses DevKit for tasks (plans, acceptance criteria, Q&A), drafts, milestones, docs and project decisions.

- `devkit agent-instructions` — Start here for DevKit work.
- `devkit <command> --help` — Commands and options (record changes via CLI only).
<!-- DEVKIT GUIDELINES END -->

<!-- groma:start -->
<!-- groma-instructions-version: 2.2.1 -->
## DevKit Architecture

This map covers the project's parts, files, connections, and flows. It can be incomplete or out of date; then the code is right.

- Before searching code for structure, flows, or where changes go, run `devkit architecture view` alone in a separate shell call (no pipe or chain).
- Non-interactive calls print plain text by default. In an interactive terminal, add `--plain` to read the map without opening it.
- Open a listed part, group, or flow with `devkit architecture view <id>`. Use `devkit architecture view <id> --markdown` for the full record.
- See a file's part and connections with `devkit architecture view <path>`.
- Skip it for local edits in known files or unrelated work.
- Change architecture records in `groma/`, `.groma/` or `docs/architecture/groma/` only with DevKit architecture commands (see `devkit architecture agent-instructions`).
<!-- groma:end -->
