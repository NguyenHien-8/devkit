# Contributing to DevKit

Use [DevKit Issues](https://github.com/NguyenHien-8/devkit/issues) for external bug reports and proposals.
Check for duplicates first. Maintainers set priorities. [DevKit Tasks](devkit/tasks/) are the authoritative
internal records for authorized implementation work.

Use [DEVELOPMENT.md](docs/development/DEVELOPMENT.md) for prerequisites, builds, tests and release procedures. Report vulnerabilities through the [security policy](SECURITY.md).

## Development workflow

All authorized implementation work on DevKit follows Task-based Development. An explicit request
authorizes its stated scope. Questions, read-only investigation and review alone require no task
and grant no implementation authority. Other projects can choose their own workflows and prefixes.

1. Run `devkit search "keywords" --type task` and `devkit task list`. Inspect matches with
   `devkit task view <id>`. Reuse an appropriate task. If none fits, run `devkit task create "Title"`
   with a description, acceptance criteria and any dependencies. Let DevKit allocate the ID.
2. Follow `devkit agent-instructions` to claim the task, move it to In Progress, plan non-trivial
   work and record progress. Use native task commands throughout. Review unresolved consequential
   decisions, scope changes and explicitly required checkpoints. Do not repeat an existing approval.
3. Apply the engineering, security and review standards in [AGENTS.md](AGENTS.md). Run affected tests
   and checks and `bun run build`. Record verification evidence and limitations, check proven criteria
   and Definition of Done items, write a final summary and mark verified work Done.

## Git workflow

Authorized developers work directly on `main` without feature branches or required pull requests.
After successful verification and review, commit the implementation and task together using
`DEV-<id> - <Task title>` and push to `origin/main`. Follow the [Git safeguards](AGENTS.md#git-workflow),
respect branch protections and never force-push. Report any blocker on the task.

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

The tag must match the reviewed package version. Preview the body from the
checkout with `node scripts/release/release-notes.cjs v1.1.0` using the intended tag.
Follow the [release procedure](docs/development/DEVELOPMENT.md#publishing-steps)
for approval, signing and publication.
