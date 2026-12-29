---
id: BACK-1185
title: Group repository scripts and tests by module
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T05:52:43Z'
updated_date: '2026-12-29T05:58:15Z'
field_updated_at:
  status: '2026-12-29T05:58:15.185Z'
  content: '2026-12-29T05:58:15.185Z'
labels: []
dependencies: []
modified_files:
  - .gitattributes
  - .github/workflows/architecture.yml
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - AGENTS.md
  - CONTRIBUTING.md
  - docs/development/DEVELOPMENT.md
  - flake.nix
  - package.json
  - scripts/architecture/sync-architecture.ts
  - scripts/benchmarks/benchmark-task-loading.ts
  - scripts/build/build.ts
  - scripts/build/prepare-bun-runtime.cjs
  - scripts/build/tests/smoke-compiled-build.ts
  - scripts/ci/run-ci-tests.ts
  - scripts/ci/run-tui-interactive-tests.sh
  - scripts/ci/tests/ci-trust.test.cjs
  - scripts/ci/tests/smoke-parallel-task-locking.sh
  - scripts/launcher/cli.cjs
  - scripts/launcher/postuninstall.cjs
  - scripts/launcher/resolveBinary.cjs
  - scripts/nix/filter-trusted-cas.cjs
  - scripts/nix/tests/update-nix.test.cjs
  - scripts/nix/update-nix.cjs
  - scripts/pages/publish-pages.mjs
  - scripts/pages/tests/publish-pages.test.mjs
  - scripts/release/macos-entitlements.plist
  - scripts/release/release-notes.cjs
  - scripts/release/sign-macos.sh
  - scripts/release/tests/release-notes.test.cjs
  - scripts/release/tests/smoke-macos-signing.sh
  - src/app/web/styles/source.css
  - tests/cli/cli-launcher.test.ts
  - tests/cli/resolveBinary.test.ts
  - tests/support/test-preload.ts
  - tests/support/test-utils.ts
ordinal: 723000
workflow_history:
  - at: '2026-12-29T05:52:44Z'
    status: In Progress
  - at: '2026-12-29T05:58:15Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Organize root scripts by ownership, separate test files inside modules and preserve existing build, packaging and workflow entry points.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Each tooling module owns its test and smoke files.
- [x] #2 Package, Nix, documentation, test fixtures and workflow references resolve.
- [x] #3 Build, smoke and affected regression checks pass.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inventory entry points, relocate tools and tests, update consumers, validate packaged launcher and local builds, then push feature/docs-changelog.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Grouped all 22 repository scripts in eight modules with module-local tests and smoke checks. Updated consumers, npm packaging, Nix, developer docs and workflows. Verified type checking, lint, upstream pins, 12 tooling tests on each host, 679 Linux platform tests (one macOS skip), 13 interactive tests, parallel locking, npm launcher, benchmark and Nix lock regeneration. Windows and Linux x64 builds passed smoke checks. Apple signing and Nix builds were unavailable.
<!-- SECTION:FINAL_SUMMARY:END -->
