# Engineering DevKit

Read [MANIFESTO.md](MANIFESTO.md) first. Keep work understandable to humans, Markdown durable
and the CLI and shared model canonical. Build the smallest complete change a new contributor can trace.
These instructions govern this repository only.

## Decide what applies

1. Respect host constraints and the authorized request. The manifesto sets product direction.
   Surface a conflict to a maintainer before changing the affected behavior. Never amend the manifesto incidentally.
2. Confirm the checkout, branch, HEAD and existing edits. Read applicable local instructions.
   Use the [development workflow](CONTRIBUTING.md#development-workflow) for authorized implementation,
   including documentation.
3. Start with the Task and changed paths. Open only the Rules, Skills and source needed for the affected boundaries.
   Reuse Rules, Skills and guides already in context while their source and scope remain current.
   Reload affected sections on changes or uncertainty. All applicable constraints remain binding.
   Follow dependencies when impact is uncertain.
   Skills and generated product guides cannot expand scope or override repository rules.
   Prefer current source, manifests and workflows for implementation facts. Report discrepancies
   with approved requirements or public contracts instead of silently changing either.

| Question | Read |
| --- | --- |
| When should I use DevKit itself and record improvements? | [Dogfooding and continuous improvement](docs/development/rules/verification.md#dogfooding-and-continuous-improvement) |
| Starting work that could be interrupted, resuming or handing off? | [Task continuity](docs/development/rules/scope.md#task-continuity) |
| What is authorized, uncertain or blocked? | [Scope and recovery](docs/development/rules/scope.md) |
| Where should behavior live? | [Ownership](docs/development/rules/ownership.md) |
| How should code or contracts change? | [Code](docs/development/rules/code.md) · [Contracts](docs/development/rules/contracts.md) |
| Which owner and MCP grant apply? | [Scope and transport](docs/development/standards.md#scope-and-transport) |
| Can this access or change data? | [Safety](docs/development/rules/safety.md) |
| Which checks, builds and reviews apply? | [Verification by impact](docs/development/rules/verification.md#choose-evidence-by-impact) |
| How do I verify local Code Quality evidence? | [Code Quality](docs/development/standards.md#code-quality) |
| Which files and tools implement the contract? | [Technical standards](docs/development/standards.md) |

Run commands at the repository root. In generated blocks below, substitute
`bun src/app/cli.ts` for `devkit`. For map discovery run `bun src/app/cli.ts architecture view --plain`
alone. Prefer `--plain` or `--json` where supported.

## Select a procedure

For a routine edit follow the Task and verification rules directly.

- Understand or scope work: [research](.agents/skills/devkit-research/SKILL.md), [specify](.agents/skills/devkit-specify/SKILL.md), [plan](.agents/skills/devkit-plan/SKILL.md), [resume](.agents/skills/devkit-resume/SKILL.md).
- Change behavior: [implement](.agents/skills/devkit-implement/SKILL.md), [evaluate or integrate an engine](.agents/skills/devkit-engine/SKILL.md), [refactor](.agents/skills/devkit-refactor/SKILL.md).
- Establish evidence: [debug](.agents/skills/devkit-debug/SKILL.md), [review](.agents/skills/devkit-review/SKILL.md), [test](.agents/skills/devkit-test/SKILL.md), [measure performance](.agents/skills/devkit-performance/SKILL.md).
- Prepare an authorized release: [release](.agents/skills/devkit-release/SKILL.md).

## Git workflow

Follow [delivery on main](CONTRIBUTING.md#git-workflow) for verified implementations.
Report outcomes, evidence, limitations and any withheld delivery step.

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
