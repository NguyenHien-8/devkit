# Contributing to DevKit

Use [DevKit Issues](https://github.com/NguyenHien-8/devkit/issues) for external bug reports and proposals.
Check for duplicates first. Maintainers set priorities. [DevKit Tasks](devkit/tasks/) are the authoritative
internal records for authorized implementation work.

Use [DEVELOPMENT.md](docs/development/DEVELOPMENT.md) for prerequisites, builds, tests and release procedures. Report vulnerabilities through the [security policy](SECURITY.md).

## Development workflow

This workflow governs **DevKit Development**. Use a native Task for every authorized
implementation here, including documentation. A question, read-only investigation or
review alone needs no Task and grants no implementation authority. Other projects
choose their own policies. See the [planning model](MANIFESTO.md#collaborative-planning).

Follow the steps in proportion to the risk. Combine steps when one observation answers
several questions. They require no separate forms or automatic approval rounds.

| Step | Decision and action |
| --- | --- |
| Goal Alignment | Define the intended outcome, acceptance criteria, exclusions and invariants under [scope](docs/development/rules/scope.md). |
| Context & Baseline | Confirm checkout, existing edits and authority. [Find or resume the Task](#working-with-tasks). Check relevant prior failures, tool versions, installed dependencies, configuration and artifact freshness. Record known failures separately from new ones. |
| Impact Analysis | Trace [owners and consumers](docs/development/rules/ownership.md), shared mechanisms, similar sites and platform risks. Select [impact and evidence](docs/development/rules/verification.md#choose-evidence-by-impact). |
| Specification & Planning | Capture required behavior on the Task or link the shared specification. Order by dependencies. Add an Implementation Plan when sequencing or risk merits it. |
| Incremental Execution | Establish a failing example where practical. Apply the smallest complete [causal change](docs/development/rules/code.md), check critical behavior early and record progress. |
| Verification & Review | Compare the final diff with the impact estimate. Check affected behavior, [reuse valid results](docs/development/rules/verification.md#builds-and-reuse) and obtain [required review](docs/development/rules/verification.md#review). |
| Acceptance | Apply the [completion criteria](docs/development/rules/verification.md#completion), including the assessment of findings. Reconcile any active checkpoint. |
| Delivery | Follow the [Git workflow](#git-workflow) within the granted authority. |
| Feedback | Report outcomes, unresolved limitations and any new [findings](docs/development/rules/verification.md#dogfooding-and-continuous-improvement) from delivery. Do not repeat the assessment or open speculative work. |

### Working with Tasks

Run commands from the checkout root. Use `bun src/app/cli.ts agent-instructions` for
command guidance as needed.

- With a known ID, read `bun src/app/cli.ts task view <id> --plain`. If the ID is unknown
  or the Task does not fit, search with `bun src/app/cli.ts search "keywords" --type task --plain`. Widen to
  `bun src/app/cli.ts task list --plain` only when necessary. Reuse a matching Task.
- If none fits, use `bun src/app/cli.ts task create "Title" -d "Outcome" --ac "Observable result"`.
  Let DevKit allocate the ID. Add dependencies when they constrain order.
- Apply [Task continuity](docs/development/rules/scope.md#task-continuity) before edits
  to interrupted work and at claim time for work at risk. Claim with
  `bun src/app/cli.ts task edit <id> -a '@your-name' -s "In Progress"` and the applicable checkpoint option.
- Update records through native commands. Use `bun src/app/cli.ts task edit <id> --append-notes "Evidence"`
  for progress and blockers. Consult `bun src/app/cli.ts task edit --help` for revision
  checks, acceptance items, Definition of Done and the final summary.

## Git workflow

Confirm authority for commit and push before delivery. A task assignment or a successful build alone grants neither.
Honor standing authorization without asking twice. Work directly on `main` without feature branches or required pull requests. Confirm the checkout,
preserve unrelated edits and respect branch protections. Never force-push. Use `gh` for GitHub work
when available. Keep external communication authorized and free of private context.

Before delivery, [assess the changelog](#changelog-and-release-preparation) and satisfy the
[applicable verification, build and review requirements](docs/development/rules/verification.md).
Respect explicit limits. If a required delivery step is blocked, excluded or unauthorized, keep the changes local and record why. Otherwise stage only the implementation
and its task, inspect the staged diff and commit with `DEV-<id> - <Task title>`.
Apply the [hook verification rule](docs/development/rules/verification.md#commit-hooks) before pushing to `origin/main`.

## Changelog and release preparation

`docs/changelogs/CHANGELOG_V<MAJOR>.md` is the authoritative release history
for each major version. **Before every development commit**, assess the change
for [the current major changelog](docs/changelogs/CHANGELOG_V1.md#unreleased).
Update `## Unreleased` for meaningful features, fixes, architecture changes,
performance improvements, security updates and compatibility changes.
Skip insignificant internal changes. Consolidate related work into one entry
describing its effect on users or maintainers. Never generate entries from
Git commits. On the task, confirm the update or explain why no entry is needed.

Group entries under `### Added`, `### Changed`, `### Fixed`, `### Deprecated`,
`### Removed` or `### Security` as needed. Link to relevant guides or pull
requests. Keep published sections intact.

When preparing an approved release, move the applicable entries below one
heading of the form `## vMAJOR.MINOR.PATCH - YYYY-MM-DD` using the release
date in UTC. Leave Unreleased at the top. Use absolute URLs in published notes
so links work on GitHub Releases. For a new major, create
`docs/changelogs/CHANGELOG_V<MAJOR>.md` and link it in [the index](CHANGELOG.md).

Never move an existing tag or change the root version outside approved release preparation.
The tag must match the reviewed package version. Preview the body from the
checkout with `node scripts/release/release-notes.cjs v1.1.0` using the intended tag.
Follow the [release procedure](docs/development/DEVELOPMENT.md#publishing-steps)
for approval, signing and publication.
