---
id: BACK-1184
title: Organize documentation and validate tagged changelogs
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T05:22:16Z'
updated_date: '2026-12-29T23:58:22Z'
field_updated_at:
  status: '2026-12-29T05:40:46.460Z'
  content: '2026-12-29T23:58:22.837Z'
labels: []
dependencies: []
modified_files:
  - .github/copilot-instructions.md
  - .github/workflows/ci.yml
  - .github/workflows/release.yml
  - AGENTS.md
  - CHANGELOG.md
  - CONTRIBUTING.md
  - README.md
  - biome.json
  - docs/README.md
  - docs/architecture/README.md
  - docs/architecture/groma/actors/ai-coding-agent.md
  - docs/architecture/groma/actors/developer.md
  - docs/architecture/groma/config.json
  - docs/architecture/groma/externals/devkit-folder.md
  - docs/architecture/groma/externals/git.md
  - docs/architecture/groma/flows/agent-edit-reaches-the-open-board.md
  - docs/architecture/groma/flows/create-a-task-with-a-free-id.md
  - docs/architecture/groma/flows/open-the-groma-map-in-the-browser.md
  - docs/architecture/groma/flows/save-a-task-edit-in-the-browser.md
  - docs/architecture/groma/flows/scan-and-reconcile-architecture.md
  - >-
    docs/architecture/groma/flows/work-on-another-branch-reaches-the-open-board.md
  - docs/architecture/groma/groups/devkit-cli-architecture-engine.md
  - docs/architecture/groma/groups/devkit-cli-browser-server.md
  - docs/architecture/groma/groups/devkit-cli-command-line.md
  - docs/architecture/groma/groups/devkit-cli-documents-and-links.md
  - docs/architecture/groma/groups/devkit-cli-shared-core.md
  - docs/architecture/groma/groups/devkit-cli-storage.md
  - docs/architecture/groma/groups/devkit-cli-tasks-and-milestones.md
  - docs/architecture/groma/groups/devkit-cli-terminal-ui.md
  - docs/architecture/groma/groups/devkit-cli-workspaces.md
  - docs/architecture/groma/groups/web-ui-architecture-map.md
  - docs/architecture/groma/groups/web-ui-navigation-and-data.md
  - docs/architecture/groma/groups/web-ui-pages.md
  - docs/architecture/groma/groups/web-ui-shared-pieces.md
  - docs/architecture/groma/index.md
  - docs/architecture/groma/project.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/agent-instructions.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/architecture-tests.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/architecture-work.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/attachments.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/change-watching.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/commands.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/configuration.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/content-store.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/core.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/cross-branch-loading.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/dependencies.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/document-decision-records.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/file-storage.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/git-operations.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-analysis.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-drafts.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-layout.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-map.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-okf.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-repositories.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-scanners.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-site.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-terminal.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/groma-work.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/markdown.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/milestones.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/output-formats.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/overview.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/project-setup.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/record-links.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/search.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/site-export.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/statistics.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/task-browser.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/task-composer.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/task-flow.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/task-identity.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/task-lifecycle.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/task-references.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-board.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-docs-and-decisions.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-drafts.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-milestones.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-overview.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-settings.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-shell.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-widgets.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/terminal-workspace.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/web-server.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/workspace-lists.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/workspace-records.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/workspaces.md
  - docs/architecture/groma/systems/devkit-md/containers/devkit-cli/container.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/api-client.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/app-shell.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/architecture-page.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/charts.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/docs-and-decisions.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/flow-view.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/groma-rendering.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/groma-viewer.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/kanban-board.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/markdown-editor.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/markdown-viewer.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/milestones-page.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/nested-tasks.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/overview-page.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/record-navigation.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/search-dialog.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/settings-and-setup.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/statistics-page.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/task-details.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/task-lists.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/task-marks.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/task-motion.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/translations.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/ui-controls.md
  - >-
    docs/architecture/groma/systems/devkit-md/containers/web-ui/components/workspace-pages.md
  - docs/architecture/groma/systems/devkit-md/containers/web-ui/container.md
  - docs/architecture/groma/systems/devkit-md/system.md
  - docs/changelogs/CHANGELOG_V1.md
  - docs/development/DEVELOPMENT.md
  - docs/guides/ADVANCED-CONFIG.md
  - docs/guides/CLI-INSTRUCTIONS.md
  - engines/groma/docs/agent-instructions/index.md
  - engines/groma/docs/agent-instructions/relationships.md
  - engines/groma/src/app/cli.ts
  - engines/groma/src/features/agent-instructions/agent-instructions.ts
  - engines/groma/src/features/agent-instructions/instructions.ts
  - engines/groma/src/features/drafts/new-parts.ts
  - engines/groma/src/features/history/revisions.ts
  - engines/groma/src/features/history/supergraph-history.ts
  - engines/groma/src/features/model/architecture-model.ts
  - engines/groma/src/features/model/group-model.ts
  - engines/groma/src/features/okf/architecture-markdown.ts
  - engines/groma/src/features/relationships/flow-model.ts
  - engines/groma/src/features/relationships/relationship-markdown.ts
  - engines/groma/src/features/scanning/runtime/source-watch.ts
  - engines/groma/src/features/setup/cli/init-command-ui.ts
  - engines/groma/src/features/visualization/web/startup/page.ts
  - engines/groma/src/features/workspaces/project-discovery.ts
  - engines/groma/src/features/workspaces/supergraph-flows.ts
  - engines/groma/src/infrastructure/architecture-location.ts
  - engines/groma/src/infrastructure/architecture-path.ts
  - engines/groma/src/infrastructure/groma-filesystem.ts
  - engines/groma/tests/integration/architecture-location.test.ts
  - scripts/ci-trust.test.cjs
  - scripts/release-notes.cjs
  - scripts/release-notes.test.cjs
  - src/app/cli/json-output.ts
  - src/shared/utc-date-display.ts
  - tests/cli/cli-decision-archive.test.ts
  - tests/cli/cli-doc-archive.test.ts
  - tests/cli/cli-doc-restore-delete.test.ts
  - >-
    docs/architecture/groma/systems/devkit-md/containers/devkit-cli/components/devkit.md
ordinal: 722000
workflow_history:
  - at: '2026-12-29T05:22:18Z'
    status: In Progress
  - at: '2026-12-29T05:40:46Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3, 4], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move guides and the OKF map under docs, keep historical projects readable and publish release notes from the tagged changelog.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Documentation, links and major-version history reflect the repository and published release.
- [x] #2 Architecture commands resolve nested, legacy and historical locations safely.
- [x] #3 Release notes require matching tag, version and one nonempty section.
- [x] #4 Verify regressions, exports, build and smoke checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Centralize location resolution and test historical and current roots. Relocate the map and guides and check links. Add release validation and tests. Build, verify and push the feature branch.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Indexed guides and major changelogs, relocated 107 OKF files and retained project and revision discovery. Release drafts use validated notes from the tagged checkout. Verified 994 local links, historical and current exports, scan, lint, types, 159 engine tests, 2026 Core tests (one macOS skip), 328 DOM tests, 12 workflow and packaging tests and Windows/Linux x64 builds and smoke checks. No live release or signing performed.
<!-- SECTION:FINAL_SUMMARY:END -->
