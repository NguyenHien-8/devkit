# Read This First

At the beginning of each conversation, read [MANIFESTO.md](MANIFESTO.md) in the
repository root before doing anything else. It is the project's constitution: who
DevKit serves, its core loop, source of truth, surface hierarchy, interface posture,
design principles, boundaries, and risks. All architecture and product decisions must
align with it.

If a request appears to conflict with the manifesto or would materially change one of its
principles, ask a project maintainer to resolve the conflict before proceeding. Do not edit
the manifesto as a side effect of implementation. Changes to it require an explicit product decision.

## Repository facts

Read the relevant repository files before claiming how commands, scripts, configuration, dependencies, or paths work.
Use [package.json](package.json), [biome.json](biome.json), and the current workflows for implementation facts. Report stale
instructions when they disagree with those facts. Current code does not override approved requirements, public contracts,
or the manifesto.

## Working agreement and scope

DevKit Tasks in `devkit/tasks/` are the authoritative internal development records. Maintainers decide priorities.
Use [GitHub Issues](https://github.com/NguyenHien-8/devkit/issues) for external reports and proposals. Link relevant
evidence to the task. A historical status, issue or comment alone does not authorize implementation.

- An explicit implementation request authorizes its stated scope. Respect any accepted task criteria.
  Background, examples, and future plans do not authorize additions. Investigation, review, and design requests
  authorize analysis only.
- Distinguish verified facts, assumptions, recommendations, and decisions made by the person requesting the work.
  If the requested solution does not fit the evidence or product, explain the problem and recommend a better approach.
- Identify the actor, entry point, and expected result before changing behavior. For fixes and internal refactors,
  restore or preserve supported behavior; no new product example is needed.
- Make routine implementation choices within scope. Pause only affected work for an unresolved consequential
  decision, approval to expand scope or a required review, including requested plan reviews and the manifesto's
  review points. Do not seek approval again for a decision already made.
- Every addition, including tests and documentation, must serve the requested outcome, an acceptance criterion, a
  documented contract, an approved example, a named invariant, or a reproduced failure. Do not add support, fallback,
  recovery, hardening, compatibility machinery, or extension points beyond that scope; propose them separately.
- If you misread the request, stop affected work, explain what you assumed and changed, and resolve the interpretation.
- Lead updates with the outcome, blocker, or decision needed. Report verified results, unchecked work, and limitations
  plainly. Keep cleanup within scope.

## Development workflow

Follow [Task-based Development](CONTRIBUTING.md#development-workflow) for every authorized implementation in
this repository, including small fixes. Read-only questions, investigation and review do not require a task.

1. Search with `devkit search "keywords" --type task` and check `devkit task list`. Inspect matches with
   `devkit task view <id>`. Reuse a suitable task. Otherwise use `devkit task create "Title"` with the scope,
   acceptance criteria and relevant dependencies. Let the native allocator and lock assign the ID.
2. Follow `devkit agent-instructions` for the task lifecycle. Claim the task with `devkit task edit <id> -a @your-name
   -s "In Progress"`. Record a plan for non-trivial work and update progress with `--append-notes`. Seek review
   for unresolved consequential choices, scope changes or explicitly required checkpoints. Recording an already
   authorized plan does not require another approval.
3. Use native commands for task changes. Verify acceptance criteria and the Definition of Done, record results and
   limitations, check only proven items and write the final summary before marking the task Done. Follow the Git
   workflow below. These repository rules take precedence over general examples in the shipped guides.

## Design for a junior developer

Design and write for a junior developer who knows the language but is new to this project and has not seen the
conversation. From the code and project documentation, they should find where a change belongs, follow the flow from
entry point to result, and identify who owns each responsibility. Describe the final system and its reasons.

Build the smallest complete implementation that produces the requested result. Keep the concrete information and
behavior the supported flow needs. Prefer clear names, explicit contracts, one source of truth, and related behavior
kept together. Fit the existing visual and architectural design, and find the owning domain before adding files, layers,
or dependencies.

Reuse a shared implementation when concerns have the same meaning. Keep validation, defaults, parse-error handling,
locking, and mutation semantics consistent across similar stores and interfaces unless an approved distinction requires
otherwise. Do not force unrelated concerns into one helper. Keep APIs small, omit unused methods, and export helpers only
when the supported flow needs them.

Remove obsolete code, duplicated state, and indirection made unnecessary by the task. Make correct use clear from the
structure, without hidden conventions or coordination across unrelated files. Do not reduce line count at the expense of
readability or add abstractions for possible future needs.

## Product and public contracts

- Humans and agents use the same product model. Keep a complete human path and human-readable guidance.
- The shared product model and CLI define the canonical workflow. The TUI and browser use the same semantics. A feature
  must not assume that users have an agent.
- Treat DevKit as a shipped CLI binary used from other repositories, where users and agents cannot inspect this
  source tree. Document conventions needed by external users and agents in CLI help, `devkit instructions`, or
  `devkit agent-instructions`.
- Evaluate compatibility against documented CLI behavior, configuration, help, and shipped instructions. Internal
  TypeScript exports are implementation details unless public docs explicitly promise them; their existence alone does
  not justify compatibility shims.
- List fields on record commands share one flag rule. On edit, the plain flag (`--label`, `--dep`, `--ref`) replaces
  the whole list. Reject blank list values before writing any changes and name the matching `--clear-<items>` flag.
  Use `--add-<item>` and `--remove-<item>` for individual entries and `--clear-<items>` to empty the list. Reject
  combinations of replacement, clearing and incremental changes for the same list. On create, the plain flag sets
  the list. A plain flag never appends. New lists get the plain flag on create and all four on edit, spelled like
  `--label`. Checklists append with `--ac` and `--dod` and address items by index. For assignees, `-a` replaces the
  list and `--clear-assignees` empties it, preserving the task take-over guard. On create, `-a ""` overrides the
  default assignee. Comments are an append-only log written with `--comment`. Read filters such as
  `task list --labels` are not mutations and keep their spelling. New task and draft list fields go in
  `TASK_LIST_FIELDS` in `src/features/tasks/cli/edit-options.ts` (labels keep their own checks; see its comment). Name a new field in the edit help
  (`EDIT_LIST_MUTATION_NOTE` in `src/features/tasks/cli/edit.ts`), `src/features/agent-instructions/guides/cli-instructions/records.md`, and the list paragraph in
  `docs/guides/CLI-INSTRUCTIONS.md`.
- Task state remains human-readable Markdown. Use product commands for semantic mutations, preserve supported data
  behavior, and follow the manifesto's identity, review, and recovery rules. Those existing requirements are in scope;
  do not treat them as speculative safeguards.

## UI descriptions

Do not add subtitles, helper text, or descriptive copy beneath headings, labels, cards, or settings by default. Prefer
one concise, self-explanatory heading or label. Only add supporting copy when explicitly requested or necessary to prevent
misunderstanding or error, and never use it to restate the heading.

## Commands and verification

| Command | Purpose |
| --- | --- |
| `bun install` | Install dependencies. |
| `bun run check:types` | Check TypeScript with Bun's built-in checker. |
| `bun run check` | Run Biome formatting, lint, and import checks without writing changes. |
| `bun run test` | Run the Bun test suite with the configured timeout. |
| `bun test --timeout=10000 <filename>` | Run a focused test file. |
| `bun run build` | Build the CLI. |
| `bun run cli` | Run the CLI from source. |
| `bun run cli config list` | List configuration values. |
| `bun run cli config get <key>` | Read a configuration value. |
| `bun run cli config set <key> <value>` | Change a configuration value with validation. |

Check types when TypeScript changes, run Biome when formatting or linting is affected, and run the relevant full or
focused tests. Meet additional checks in the request and any applicable Definition of Done.
`bun run check` does not run types or tests. Repeat affected checks after fixes. Once checks pass, broaden or
repeat them only for new changes, failures, or unresolved concerns.

The [CI workflow](.github/workflows/ci.yml) also runs packaging, platform, and interactive TUI checks; reproduce relevant
checks locally when changing those areas. The [CI test runner](scripts/ci/run-ci-tests.ts) separates parallel tests from the
serial DOM pass; preserve that distinction when changing test execution.

Follow [biome.json](biome.json) for formatting and lint rules: tabs and double quotes for supported source files, with
configured overrides. The pre-commit hook runs the `lint-staged` rules in [package.json](package.json), which can rewrite
matching staged files. Review the staged diff before committing and check the final commit diff for unexpected changes
before pushing.

For documentation and instruction edits, verify changed links and commands against the repository and run any additional
checks required by the request or an applicable Definition of Done. Test shipped help or instruction output when
it proves a supported contract. Avoid freezing incidental wording or inventory documentation.

## Tests

Before adding a unit test for a single function, run `cccc --pretty <source-file>` and read that function's `cognitive`
score. If the score is **5 or lower**, skip the unit test unless the behavior being tested depends on a regular
expression. Tests of a supported flow may exercise functions of any score. [cccc documentation](https://github.com/moznion/cccc#usage)

Test domain rules, public contracts, and observable behavior. Before adding or extending a test, inspect existing coverage
and identify the supported rule, the concrete wrong result it would catch, and the smallest missing check. Prefer
extending relevant coverage over duplicating it across layers. Zero new tests is valid when existing checks prove the
requested result.

Use isolated fixtures and temporary directories, with cleanup, rather than the repository's live devkit. Avoid assertions
that merely repeat fixture data, private implementation details, or decorative wording. Exact values are appropriate when
a documented command or protocol requires them. For a bug fix, show the regression test failing before the fix and passing
after it when practical.

Investigate failures before rerunning. Do not weaken assertions, narrow scenarios, increase timeouts, or add retries just
to get a pass. If a test passes alone but fails in the suite, investigate isolation and shared state. Ask only when a
missing decision blocks the supported fix; continue evidence-based debugging within scope.

## Review and completion

The agent performs its own specification and quality reviews. Compare the result with the request, manifesto, documented
behavior and any applicable acceptance criteria and Definition of Done. Trace the changed flow as a junior developer and ask:

- Can I find where a similar change belongs and follow the data and control flow?
- Do names and contracts explain ownership and correct use?
- What could I misunderstand or accidentally break?
- What code, state, or indirection can be removed without changing required behavior?

After the required code checks pass, use the `codehygiene` skill to review the files changed by the task. Focus on
findings in the lines you changed. Apply suggestions that make the code easier to follow and preserve its behavior.
[Code Hygiene instructions](https://github.com/brianbell-x/codehygiene#use)

Apply reasonable review findings within the approved scope and rerun affected checks. Ask for approval only when
applying a finding would change the scope. Prefer clearer structure over comments that explain hidden conventions.

For substantial domain or architecture changes, or when explicitly requested, obtain one cold simplicity review after
focused checks. Give that reviewer the scope, diff, and repository without conversation history; ask it to explain the
flow and identify removable complexity. Apply in-scope findings, then perform the specification and quality reviews.
Finally, obtain one separate complexity review with the full conversation context. Small fixes, small behavior-preserving
refactors, and documentation changes use the agent's own review unless external review is explicitly requested.

Reviews must not invent requirements, support commitments, or speculative edge cases. A finding blocks completion only
when it identifies an unmet accepted requirement, Definition of Done item, manifesto rule, documented public contract, or
reproduced failure in the supported flow. Keep other improvements as optional follow-ups. Limit re-review to original
findings and regressions from their fixes; do not turn each round into a new general audit.

Stop when the requested result is verified, required reviews are complete, and no supported blocking finding remains.
Record evidence against the requested outcome and any task criteria. Report what changed, how it was verified,
and any remaining limitations.

## Maintainer workflow

- Treat GitHub issues as reports, proposals, or evidence, not implementation specs. Evaluate the requested solution
  against the manifesto, public contracts, and current documented behavior before implementing it.
- Resolve consequential product ambiguities with a maintainer. For broad features, establish scope on the
  task before implementation and link any relevant discussion.

- When posting publicly on behalf of a contributor or maintainer, use neutral language and say whose agent you are
  when attribution is needed. Keep private strategy, roadmap, and status framing out of public issues and PR discussions.

## Git workflow

- Inspect current changes before editing shared files. Preserve unrelated changes by other contributors and agents.
  Do not revert, reformat, or stage them.
- Work directly on `main`. Do not create feature branches. No pull request is required.
  Confirm the checkout, respect branch protections and explicit limits, and never force-push.
- **Before every development commit**, [assess the changelog](CONTRIBUTING.md#changelog-and-release-preparation).
  Consolidate meaningful changes under `Unreleased` in the relevant major changelog. Record the reason on
  the task when an entry is unnecessary.
- Run the affected checks and `bun run build`. After successful verification and review, commit each
  implementation together with its task record and push to `origin/main`. Use the exact task ID and title
  as the subject, `DEV-<id> - <Task title>`. If blocked, retain the work and record the blocker on the task.
- Use `gh` for GitHub work when available.

### Releases

Follow [changelog conventions](CONTRIBUTING.md#changelog-and-release-preparation)
and the [release procedure](docs/development/DEVELOPMENT.md#publishing-steps).
Only an approved version tag matching the reviewed package and changelog can
be published through the release workflow. Never manually bump the root package
version, publish a draft by hand or move an existing tag.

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
