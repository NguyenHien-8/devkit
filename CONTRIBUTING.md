# Contributing to DevKit

Use [DevKit Issues](https://github.com/NguyenHien-8/devkit/issues) for bugs, proposals and maintainer decisions on priorities. Check open issues for duplicates. Retained task records in this checkout are useful context. A maintainer decision in this repository establishes whether the work is current.

For an approved change, use the repository task workflow in [AGENTS.md](AGENTS.md) and the [pull request template](.github/PULL_REQUEST_TEMPLATE.md). Include the approved issue, the associated DevKit task and evidence against the acceptance criteria.

Use [DEVELOPMENT.md](docs/development/DEVELOPMENT.md) for prerequisites, builds, tests and release procedures. Report vulnerabilities through the [security policy](SECURITY.md).

## Changelog and release preparation

Record meaningful changes under `## Unreleased` in
[the current major changelog](docs/changelogs/CHANGELOG_V1.md). Group entries
under `### Added`, `### Changed`, `### Fixed`, `### Deprecated`, `### Removed`
or `### Security` as needed. Explain the effect on users or maintainers and
link to relevant guides or pull requests. Keep published sections intact.

When preparing an approved release, move the applicable entries below one
heading of the form `## vMAJOR.MINOR.PATCH - YYYY-MM-DD` using the release
date in UTC. Leave Unreleased at the top. Use absolute URLs in published notes
so links work on GitHub Releases. For a new major, create
`docs/changelogs/CHANGELOG_V<MAJOR>.md` and link it in [the index](CHANGELOG.md).

The tag must match the reviewed package version. Preview the body from the
checkout with `node scripts/release/release-notes.cjs v1.1.0` using the intended tag.
Follow the [release procedure](docs/development/DEVELOPMENT.md#publishing-steps)
for approval, signing and publication.
