# Engineering DevKit

Read [MANIFESTO.md](MANIFESTO.md) first. Keep work understandable to humans, Markdown durable
and the CLI and shared model canonical. Build the smallest complete change a new contributor can trace.
These instructions govern this repository only.

## Decide what applies

1. Respect host constraints and the authorized request. The manifesto sets product direction.
   Surface a conflict to a maintainer before changing the affected behavior. Never amend the manifesto incidentally.
2. Confirm the checkout, branch, HEAD and existing edits. Read applicable local instructions.
   Use the [development workflow](CONTRIBUTING.md#development-workflow) for authorized implementation,
   including documentation. Search and reuse a Task before creating one. Read-only work needs no Task.
3. Use the relevant rule below for decisions and a matching skill only when its procedure helps.
   Skills and generated product guides cannot expand scope or override repository rules.
   Prefer current source, manifests and workflows for implementation facts. Report discrepancies
   with approved requirements or public contracts instead of silently changing either.

| Question | Read |
| --- | --- |
| What is authorized, uncertain or blocked? | [Scope and recovery](docs/development/rules/scope.md) |
| Where should behavior live? | [Ownership](docs/development/rules/ownership.md) |
| How should code or contracts change? | [Code](docs/development/rules/code.md) · [Contracts](docs/development/rules/contracts.md) |
| Can this access or change data? | [Safety](docs/development/rules/safety.md) |
| What evidence and review are needed? | [Verification](docs/development/rules/verification.md) |
| Which files and tools implement the contract? | [Technical standards](docs/development/standards.md) |

## Select a procedure

Open only the relevant `SKILL.md`. These are independent procedures, not sequential gates.
For a routine edit follow the Task and verification rules directly.

- Understand or scope work: [research](.codex/skills/devkit-research/SKILL.md), [specify](.codex/skills/devkit-specify/SKILL.md), [plan](.codex/skills/devkit-plan/SKILL.md), [resume](.codex/skills/devkit-resume/SKILL.md).
- Change behavior: [implement](.codex/skills/devkit-implement/SKILL.md), [evaluate or integrate an engine](.codex/skills/devkit-engine/SKILL.md), [refactor](.codex/skills/devkit-refactor/SKILL.md).
- Establish evidence: [debug](.codex/skills/devkit-debug/SKILL.md), [review](.codex/skills/devkit-review/SKILL.md), [test](.codex/skills/devkit-test/SKILL.md), [measure performance](.codex/skills/devkit-performance/SKILL.md).
- Prepare an authorized release: [release](.codex/skills/devkit-release/SKILL.md).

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
