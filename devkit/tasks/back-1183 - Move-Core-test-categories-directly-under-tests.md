---
id: BACK-1183
title: Move Core test categories directly under tests
status: Done
assignee:
  - '@codex'
created_date: '2026-12-29T04:53:39Z'
updated_date: '2026-12-29T04:55:43Z'
field_updated_at:
  status: '2026-12-29T04:55:43.788Z'
  content: '2026-12-29T04:55:43.789Z'
labels: []
dependencies: []
modified_files:
  - DEVELOPMENT.md
  - bunfig.toml
  - package.json
  - scripts/ci-trust.test.cjs
  - scripts/run-ci-tests.ts
  - scripts/run-tui-interactive-tests.sh
  - scripts/update-nix.test.cjs
  - src/app/cli/json-output.ts
  - tests/api/server-assets.test.ts
  - tests/api/server-browser-open.test.ts
  - tests/api/server-cleanup-endpoint.test.ts
  - tests/api/server-documents-endpoint.test.ts
  - tests/api/server-drafts-endpoint.test.ts
  - tests/api/server-duplicate-repair.test.ts
  - tests/api/server-groma-plugin.test.ts
  - tests/api/server-hostname.test.ts
  - tests/api/server-init.test.ts
  - tests/api/server-project-files.test.ts
  - tests/api/server-records-2-0.test.ts
  - tests/api/server-search-endpoint.test.ts
  - tests/api/server-statistics-endpoint.test.ts
  - tests/api/server-tasks-spa-fallback.test.ts
  - tests/api/server-workspace-records.test.ts
  - tests/api/server-workspace.test.ts
  - tests/cli/cli-and-workspace-statistics.test.ts
  - tests/cli/cli-browser-port.test.ts
  - tests/cli/cli-decision-archive.test.ts
  - tests/cli/cli-doc-archive.test.ts
  - tests/cli/cli-doc-decision-board.test.ts
  - tests/cli/cli-doc-restore-delete.test.ts
  - tests/cli/cli-doctor.test.ts
  - tests/cli/cli-draft-edit.test.ts
  - tests/cli/cli-init-create.test.ts
  - tests/cli/cli-json-output.test.ts
  - tests/cli/cli-json-watch.test.ts
  - tests/cli/cli-launcher.test.ts
  - tests/cli/cli-milestone-management.test.ts
  - tests/cli/cli-pipe-output.test.ts
  - tests/cli/cli-records-2-0.test.ts
  - tests/cli/cli-root-entry.test.ts
  - tests/cli/cli-search-command.test.ts
  - tests/cli/cli-task-batch-edit.test.ts
  - tests/cli/cli-task-delete.test.ts
  - tests/cli/cli-task-flow.test.ts
  - tests/cli/cli-task-list.test.ts
  - tests/cli/cli-task-restore.test.ts
  - tests/cli/cli-task-state.test.ts
  - tests/cli/cli-task-view-edit.test.ts
  - tests/cli/cli-upgrade-v1.test.ts
  - tests/cli/completion.test.ts
  - tests/cli/config-commands.test.ts
  - tests/cli/helper.test.ts
  - tests/cli/resolveBinary.test.ts
  - tests/cli/watch-json.test.ts
  - tests/fixtures/certificate-trust/README.md
  - tests/fixtures/certificate-trust/compromised-cas.json
  - tests/fixtures/certificate-trust/incident-server-aaa.pem
  - tests/fixtures/certificate-trust/incident-server-emudhra.pem
  - tests/fixtures/certificate-trust/proxy-loopback.pem
  - tests/fixtures/certificate-trust/registry-ca.pem
  - tests/fixtures/certificate-trust/registry-server-key.pem
  - tests/fixtures/certificate-trust/registry-server.pem
  - tests/fixtures/certificate-trust/rejected-registry-ca.pem
  - tests/fixtures/certificate-trust/trusted-registry-ca.pem
  - tests/fixtures/crlf-template-init.ts
  - tests/fixtures/task-list-order-fixture.ts
  - tests/fixtures/unreadable-reference.ts
  - tests/integration/agent-instructions.test.ts
  - tests/integration/archived-task-folders.test.ts
  - tests/integration/atomic-task-create.test.ts
  - tests/integration/auto-commit.test.ts
  - tests/integration/config-watcher.test.ts
  - tests/integration/content-identity.test.ts
  - tests/integration/content-store.test.ts
  - tests/integration/core-move-tasks-to-status.test.ts
  - tests/integration/core-records-lifecycle.test.ts
  - tests/integration/core-state-machines.test.ts
  - tests/integration/core.test.ts
  - tests/integration/decision-supersession.test.ts
  - tests/integration/dependency.test.ts
  - tests/integration/devkit-directory.test.ts
  - tests/integration/docs-recursive.test.ts
  - tests/integration/duplicate-task-repair.test.ts
  - tests/integration/filesystem-task-cache.test.ts
  - tests/integration/filesystem.test.ts
  - tests/integration/find-devkit-root.test.ts
  - tests/integration/git-certificate-trust.test.ts
  - tests/integration/git.test.ts
  - tests/integration/id-generation.test.ts
  - tests/integration/offline-mode.test.ts
  - tests/integration/promote-task-answer.test.ts
  - tests/integration/runtime-cwd.test.ts
  - tests/integration/search-service.test.ts
  - tests/integration/shared-branch-task-loader.test.ts
  - tests/integration/stable-read.test.ts
  - tests/integration/status-callback.test.ts
  - tests/integration/task-field-history.test.ts
  - tests/integration/task-watcher.test.ts
  - tests/integration/task-workflow-history.test.ts
  - tests/integration/workspace-board.test.ts
  - tests/integration/workspace-list.test.ts
  - tests/integration/workspace-milestones.test.ts
  - tests/integration/workspace-records.test.ts
  - tests/integration/worktree-refresh.test.ts
  - tests/integration/worktree-task-id-allocation.test.ts
  - tests/interactive/board-tui-multi-move-pty.test.ts
  - tests/interactive/tui-agent-instructions-refresh-pty.test.ts
  - tests/interactive/tui-draft-picker-pty.test.ts
  - tests/interactive/tui-interactive-editor-handoff.test.ts
  - tests/interactive/tui-ready-filter-pty.test.ts
  - tests/interactive/tui-task-list-order-pty.test.ts
  - tests/interactive/tui-workspace-records-pty.test.ts
  - tests/support/pin-timezone.ts
  - tests/support/react-dom-input.ts
  - tests/support/react-dom-preload.ts
  - tests/support/test-cli.ts
  - tests/support/test-preload.ts
  - tests/support/test-utils.ts
  - tests/tui/board-tui-move.test.ts
  - tests/tui/statistics-tui-model.test.ts
  - tests/tui/task-yank-popup.test.ts
  - tests/tui/tui-app-shell.test.ts
  - tests/tui/tui-edit-outcome-notice.test.ts
  - tests/tui/tui-statistics.test.ts
  - tests/tui/tui-task-composer.test.ts
  - tests/tui/unified-view-loading.test.ts
  - tests/unit/code-path.test.ts
  - tests/unit/dependency-graph.test.ts
  - tests/unit/github-file-url.test.ts
  - tests/unit/lanes.test.ts
  - tests/unit/markdown.test.ts
  - tests/unit/milestone-lanes.test.ts
  - tests/unit/prefix-config.test.ts
  - tests/unit/statistics.test.ts
  - tests/unit/structured-sections-code-fences.test.ts
  - tests/unit/task-identity-index.test.ts
  - tests/web/mermaid-markdown.test.tsx
  - tests/web/react-dom-preload.test.ts
  - tests/web/web-board-batch-move.test.tsx
  - tests/web/web-draft-editing.test.tsx
  - tests/web/web-duplicate-id-repair.test.tsx
  - tests/web/web-groma-architecture.test.tsx
  - tests/web/web-markdown-editor-and-panel.test.tsx
  - tests/web/web-project-overview.test.tsx
  - tests/web/web-records-2-0.test.tsx
  - tests/web/web-search-dialog.test.tsx
  - tests/web/web-settings-save.test.tsx
  - tests/web/web-statistics-studio.test.tsx
  - tests/web/web-task-detail-deeplink.test.tsx
  - tests/web/web-task-details-demote.test.tsx
  - tests/web/web-task-details-unsaved-navigation.test.tsx
  - tests/web/web-tasks-page.test.tsx
  - tests/web/web-theme.test.tsx
  - tests/web/web-ui-library.test.tsx
  - tests/web/web-workspace-overview.test.tsx
ordinal: 721000
workflow_history:
  - at: '2026-12-29T04:53:40Z'
    status: In Progress
  - at: '2026-12-29T04:55:43Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2], dod: [1, 2, 3]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove the redundant core directory and preserve the Groma test tree.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All nine categories live directly under tests and runner paths resolve.
- [x] #2 Verify test discovery, focused tests and the build.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 bun run check:types passes when TypeScript touched
- [x] #2 bun run check . passes when formatting/linting touched
- [x] #3 bun test (or scoped test) passes
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Move the nine directories, adjust imports and commands, check suite coverage and build on main.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved nine categories directly under tests. All 147 files including 128 suites are accounted for. Updated the Bun root, imports, fixtures, runner lists, comments and docs. Groma is unchanged. Type checks, lint, 296 focused Windows tests, four archive link cases, ten platform cases and a Windows standalone build and smoke test passed. Full Linux and Groma suites were not repeated for this path change.
<!-- SECTION:FINAL_SUMMARY:END -->
