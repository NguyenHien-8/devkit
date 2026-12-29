# Contributing to DevKit

Use [DevKit Issues](https://github.com/NguyenHien-8/devkit/issues) for bugs, proposals and maintainer decisions on priorities. Check open issues for duplicates. Retained task records in this checkout are useful context. A maintainer decision in this repository establishes whether the work is current.

Use [DEVELOPMENT.md](docs/development/DEVELOPMENT.md) for prerequisites, builds, tests and release procedures. Report vulnerabilities through the [security policy](SECURITY.md).

## Development workflow

An explicit implementation request authorizes the stated scope. A request for
investigation or design alone does not authorize implementation. For broad
features, start with a scoped issue or discussion before implementation.

- **Direct Development** fits well-scoped, authorized changes. Work from the
  request and verify the expected outcome. You can proceed without creating
  a DevKit task, writing an implementation plan or seeking routine plan approval.
- **Task-based Development** applies when requested or when a durable plan,
  dependencies, coordination between agents or continuity across sessions
  would help. Search first with
  `devkit search "keywords" --type task` and inspect matches with
  `devkit task view BACK-123`. Reuse a suitable task. Only create one with
  `devkit task create "Title"` if none fits. Keep acceptance criteria,
  dependencies, progress and the verified outcome on the task. For non-trivial
  task work, record the implementation plan before coding.

We encourage trying DevKit on real work here. You can contribute without
using it for task tracking.

In both modes, make routine choices within scope. Pause affected work only
for unresolved consequential decisions, approval to expand scope or an
explicitly required review. Recording a plan does not itself require a new
approval. Respect prior approvals. Apply the same engineering,
security, testing and review standards in [AGENTS.md](AGENTS.md), with review
proportional to risk. Verify the requested outcome and any applicable task
criteria and Definition of Done.

## Pull requests

Follow the [Git workflow](AGENTS.md#git-workflow) in either mode. Direct
Development grants no special access to `main`. Before opening a PR, obtain
maintainer approval for that PR in a GitHub issue. Link the approval in the
[pull request template](.github/PULL_REQUEST_TEMPLATE.md), describe the
outcome and provide verification evidence and limitations. Include a task ID
only for task-based work and link a plan only when applicable.

## Changelog and release preparation

`docs/changelogs/CHANGELOG_V<MAJOR>.md` is the authoritative release history
for each major version. **Before every development commit**, assess the change
for [the current major changelog](docs/changelogs/CHANGELOG_V1.md#unreleased).
Update `## Unreleased` for meaningful features, fixes, architecture changes,
performance improvements, security updates and compatibility changes.
Skip insignificant internal changes. Consolidate related work into one entry
describing its effect on users or maintainers. Never generate entries from
Git commits. In the PR, confirm the update or explain why no entry is needed.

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
