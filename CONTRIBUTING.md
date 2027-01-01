# Contributing to DevKit

Use [DevKit Issues](https://github.com/NguyenHien-8/devkit/issues) for external bug reports and proposals.
Check for duplicates first. Maintainers set priorities. [DevKit Tasks](devkit/tasks/) are the authoritative
internal records for authorized implementation work.

Use [DEVELOPMENT.md](docs/development/DEVELOPMENT.md) for prerequisites, builds, tests and release procedures. Report vulnerabilities through the [security policy](SECURITY.md).

## Development workflow

All authorized implementation work on DevKit follows Task-based Development. An explicit request
authorizes its stated scope. Questions, read-only investigation and review alone require no task
and grant no implementation authority. Other projects can choose their own workflows and prefixes.

1. With a known ID, inspect `bun src/app/cli.ts task view <id> --plain` directly. Otherwise use
   `bun src/app/cli.ts search "keywords" --type task --plain` and inspect relevant matches.
   Use `bun src/app/cli.ts task list --plain` only if discovery needs a wider view. Reuse a matching task.
   If the ID is unsuitable, search before creating work. When none fits, run
   `bun src/app/cli.ts task create "Title"` with a description, acceptance criteria and any dependencies.
   Let DevKit allocate the ID.
2. Consult `bun src/app/cli.ts agent-instructions` when command guidance is needed. Claim with
   `bun src/app/cli.ts task edit <id> -a '@your-name' -s "In Progress"`. Plan non-trivial
   work and record progress. Apply [Task continuity](docs/development/rules/scope.md#task-continuity)
   at claim time for work at risk of interruption. Use native task commands throughout. Review unresolved consequential
   decisions, scope changes and explicitly required checkpoints. Do not repeat an existing approval.
3. Follow the [verification and review rules](docs/development/rules/verification.md).
   Record progress with `bun src/app/cli.ts task edit <id> --append-notes "Evidence"`. Check only proven
   acceptance criteria and Definition of Done items. Write the final summary and mark verified
   work Done. Record blockers and unfinished criteria on the task.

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
