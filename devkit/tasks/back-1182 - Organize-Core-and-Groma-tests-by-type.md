---
id: BACK-1182
title: Organize Core and Groma tests by type
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T04:21:45Z'
updated_date: '2026-12-29T04:30:43Z'
field_updated_at:
  content: '2026-12-29T04:30:43.277Z'
  status: '2026-12-29T04:30:43.277Z'
labels: []
dependencies: []
modified_files:
  - DEVELOPMENT.md
  - bunfig.toml
  - engines/groma/tests/integration/draft-accept.test.ts
  - engines/groma/tests/integration/draft-upgrade.test.ts
  - engines/groma/tests/integration/filesystem-access.test.ts
  - engines/groma/tests/integration/flows.test.ts
  - engines/groma/tests/integration/group-records.test.ts
  - engines/groma/tests/integration/native.test.ts
  - engines/groma/tests/integration/rename.test.ts
  - engines/groma/tests/integration/revision-comparison.test.ts
  - engines/groma/tests/integration/scanner-compatibility.test.ts
  - engines/groma/tests/integration/scanner-discovery.test.ts
  - engines/groma/tests/integration/scanner-recommendations.test.ts
  - engines/groma/tests/integration/scanner-source-watch.test.ts
  - engines/groma/tests/integration/scanner-update.test.ts
  - engines/groma/tests/integration/source-index.test.ts
  - engines/groma/tests/integration/work.test.ts
  - engines/groma/tests/support/helpers.ts
  - engines/groma/tests/unit/architecture-color.test.ts
  - engines/groma/tests/unit/architecture-findings.test.ts
  - engines/groma/tests/unit/sheet-compose.test.ts
  - engines/groma/tests/unit/work-folding.test.ts
  - engines/groma/tests/unit/work-pins.test.ts
  - engines/groma/tests/unit/work-status-filter.test.ts
  - engines/groma/tests/upstream/sheet-port-matching.test.ts
  - engines/groma/tests/upstream/web-camera-motion.test.ts
  - engines/groma/tests/upstream/web-map-animator.test.ts
  - engines/groma/tests/upstream/web-map-pointer.test.ts
  - engines/groma/tests/upstream/web-task-camera.test.ts
  - engines/groma/tests/upstream/work-summary.test.ts
  - engines/groma/tests/web/web-c4-filter.test.ts
  - engines/groma/tests/web/web-camera-layer.test.ts
  - engines/groma/tests/web/web-duplicates.test.ts
  - engines/groma/tests/web/web-embedding.test.ts
  - engines/groma/tests/web/web-layer-mode.test.ts
  - engines/groma/tests/web/web-revisions.test.ts
  - engines/groma/tests/web/web-workspace.test.ts
  - >-
    groma/systems/devkit-md/containers/devkit-cli/components/architecture-tests.md
  - package.json
  - scripts/run-ci-tests.ts
  - scripts/run-tui-interactive-tests.sh
  - scripts/sync-architecture.ts
  - src/app/cli/json-output.ts
  - tests/core/api/server-assets.test.ts
  - tests/core/api/server-browser-open.test.ts
  - tests/core/api/server-cleanup-endpoint.test.ts
  - tests/core/api/server-documents-endpoint.test.ts
  - tests/core/api/server-drafts-endpoint.test.ts
  - tests/core/api/server-duplicate-repair.test.ts
  - tests/core/api/server-groma-plugin.test.ts
  - tests/core/api/server-hostname.test.ts
  - tests/core/api/server-init.test.ts
  - tests/core/api/server-project-files.test.ts
  - tests/core/api/server-records-2-0.test.ts
  - tests/core/api/server-search-endpoint.test.ts
  - tests/core/api/server-statistics-endpoint.test.ts
  - tests/core/api/server-tasks-spa-fallback.test.ts
  - tests/core/api/server-workspace-records.test.ts
  - tests/core/api/server-workspace.test.ts
  - tests/core/cli/cli-and-workspace-statistics.test.ts
  - tests/core/cli/cli-browser-port.test.ts
  - tests/core/cli/cli-decision-archive.test.ts
  - tests/core/cli/cli-doc-archive.test.ts
  - tests/core/cli/cli-doc-decision-board.test.ts
  - tests/core/cli/cli-doc-restore-delete.test.ts
  - tests/core/cli/cli-doctor.test.ts
  - tests/core/cli/cli-draft-edit.test.ts
  - tests/core/cli/cli-init-create.test.ts
  - tests/core/cli/cli-json-output.test.ts
  - tests/core/cli/cli-json-watch.test.ts
  - tests/core/cli/cli-launcher.test.ts
  - tests/core/cli/cli-milestone-management.test.ts
  - tests/core/cli/cli-pipe-output.test.ts
  - tests/core/cli/cli-records-2-0.test.ts
  - tests/core/cli/cli-root-entry.test.ts
  - tests/core/cli/cli-search-command.test.ts
  - tests/core/cli/cli-task-batch-edit.test.ts
  - tests/core/cli/cli-task-delete.test.ts
  - tests/core/cli/cli-task-flow.test.ts
  - tests/core/cli/cli-task-list.test.ts
  - tests/core/cli/cli-task-restore.test.ts
  - tests/core/cli/cli-task-state.test.ts
  - tests/core/cli/cli-task-view-edit.test.ts
  - tests/core/cli/cli-upgrade-v1.test.ts
  - tests/core/cli/completion.test.ts
  - tests/core/cli/config-commands.test.ts
  - tests/core/cli/helper.test.ts
  - tests/core/cli/resolveBinary.test.ts
  - tests/core/cli/watch-json.test.ts
  - tests/core/fixtures/crlf-template-init.ts
  - tests/core/fixtures/task-list-order-fixture.ts
  - tests/core/integration/agent-instructions.test.ts
  - tests/core/integration/archived-task-folders.test.ts
  - tests/core/integration/atomic-task-create.test.ts
  - tests/core/integration/auto-commit.test.ts
  - tests/core/integration/config-watcher.test.ts
  - tests/core/integration/content-identity.test.ts
  - tests/core/integration/content-store.test.ts
  - tests/core/integration/core-move-tasks-to-status.test.ts
  - tests/core/integration/core-records-lifecycle.test.ts
  - tests/core/integration/core-state-machines.test.ts
  - tests/core/integration/core.test.ts
  - tests/core/integration/decision-supersession.test.ts
  - tests/core/integration/dependency.test.ts
  - tests/core/integration/devkit-directory.test.ts
  - tests/core/integration/docs-recursive.test.ts
  - tests/core/integration/duplicate-task-repair.test.ts
  - tests/core/integration/filesystem-task-cache.test.ts
  - tests/core/integration/filesystem.test.ts
  - tests/core/integration/find-devkit-root.test.ts
  - tests/core/integration/git-certificate-trust.test.ts
  - tests/core/integration/git.test.ts
  - tests/core/integration/id-generation.test.ts
  - tests/core/integration/offline-mode.test.ts
  - tests/core/integration/promote-task-answer.test.ts
  - tests/core/integration/runtime-cwd.test.ts
  - tests/core/integration/search-service.test.ts
  - tests/core/integration/shared-branch-task-loader.test.ts
  - tests/core/integration/stable-read.test.ts
  - tests/core/integration/status-callback.test.ts
  - tests/core/integration/task-field-history.test.ts
  - tests/core/integration/task-watcher.test.ts
  - tests/core/integration/task-workflow-history.test.ts
  - tests/core/integration/workspace-board.test.ts
  - tests/core/integration/workspace-list.test.ts
  - tests/core/integration/workspace-milestones.test.ts
  - tests/core/integration/workspace-records.test.ts
  - tests/core/integration/worktree-refresh.test.ts
  - tests/core/integration/worktree-task-id-allocation.test.ts
  - tests/core/interactive/board-tui-multi-move-pty.test.ts
  - tests/core/interactive/tui-agent-instructions-refresh-pty.test.ts
  - tests/core/interactive/tui-draft-picker-pty.test.ts
  - tests/core/interactive/tui-interactive-editor-handoff.test.ts
  - tests/core/interactive/tui-ready-filter-pty.test.ts
  - tests/core/interactive/tui-task-list-order-pty.test.ts
  - tests/core/interactive/tui-workspace-records-pty.test.ts
  - tests/core/support/pin-timezone.ts
  - tests/core/support/react-dom-input.ts
  - tests/core/support/react-dom-preload.ts
  - tests/core/support/test-cli.ts
  - tests/core/support/test-preload.ts
  - tests/core/support/test-utils.ts
  - tests/core/tui/board-tui-move.test.ts
  - tests/core/tui/statistics-tui-model.test.ts
  - tests/core/tui/task-yank-popup.test.ts
  - tests/core/tui/tui-app-shell.test.ts
  - tests/core/tui/tui-edit-outcome-notice.test.ts
  - tests/core/tui/tui-statistics.test.ts
  - tests/core/tui/tui-task-composer.test.ts
  - tests/core/tui/unified-view-loading.test.ts
  - tests/core/unit/code-path.test.ts
  - tests/core/unit/dependency-graph.test.ts
  - tests/core/unit/github-file-url.test.ts
  - tests/core/unit/lanes.test.ts
  - tests/core/unit/markdown.test.ts
  - tests/core/unit/milestone-lanes.test.ts
  - tests/core/unit/prefix-config.test.ts
  - tests/core/unit/statistics.test.ts
  - tests/core/unit/structured-sections-code-fences.test.ts
  - tests/core/unit/task-identity-index.test.ts
  - tests/core/web/mermaid-markdown.test.tsx
  - tests/core/web/react-dom-preload.test.ts
  - tests/core/web/web-board-batch-move.test.tsx
  - tests/core/web/web-draft-editing.test.tsx
  - tests/core/web/web-duplicate-id-repair.test.tsx
  - tests/core/web/web-groma-architecture.test.tsx
  - tests/core/web/web-markdown-editor-and-panel.test.tsx
  - tests/core/web/web-project-overview.test.tsx
  - tests/core/web/web-records-2-0.test.tsx
  - tests/core/web/web-search-dialog.test.tsx
  - tests/core/web/web-settings-save.test.tsx
  - tests/core/web/web-statistics-studio.test.tsx
  - tests/core/web/web-task-detail-deeplink.test.tsx
  - tests/core/web/web-task-details-demote.test.tsx
  - tests/core/web/web-task-details-unsaved-navigation.test.tsx
  - tests/core/web/web-tasks-page.test.tsx
  - tests/core/web/web-theme.test.tsx
  - tests/core/web/web-ui-library.test.tsx
  - tests/core/web/web-workspace-overview.test.tsx
ordinal: 720000
workflow_history:
  - at: '2026-12-29T04:21:46Z'
    status: In Progress
  - at: '2026-12-29T04:30:43Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2, 3], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Group the two test trees by test type and keep all existing commands, fixtures, discovery and upstream checks working on main.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Both test modules group suites by test type and separate shared helpers.
- [x] #2 Imports, fixtures, runners, map and upstream sync refer to the correct paths.
- [x] #3 Run type checks, lint, regression tests and standalone build before pushing main.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inventory suites and path dependencies. Move tests within each module and synchronize references. Compare discovery with the baseline, run both suites and build. Commit and push main as requested.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
All 128 Core and 34 engine suites remain discoverable. Checked configured files against the original platform, DOM, terminal and archive test selections and verified the pinned scanner manifests and six upstream suites. Architecture lint reported no drift.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Grouped suites by type within Core and Groma and moved shared setup to support. Updated imports, fixtures, preloads, runners, upstream mapping and documentation. Type checks, lint and Linux and Windows x64 builds and smoke tests passed. The full Linux run passed 156 engine, 2023 Core and 328 DOM tests with one platform skip and three failures. Fixed two dynamic imports and added the missing ssh-keygen executable to the temporary container. Both affected files passed on rerun, all 130 tests. Compiled Linux TUI passed 13 tests. Windows passed 59 filesystem tests and four archive link tests.
<!-- SECTION:FINAL_SUMMARY:END -->
