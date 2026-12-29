#!/usr/bin/env bash
set -euo pipefail

if ! command -v expect >/dev/null 2>&1; then
	echo "Interactive TUI tests require expect." >&2
	exit 1
fi

echo "Running interactive TUI tests with expect..."
RUN_INTERACTIVE_TUI_TESTS=1 bun test \
	tests/core/interactive/tui-interactive-editor-handoff.test.ts \
	tests/core/interactive/tui-draft-picker-pty.test.ts \
	tests/core/interactive/tui-ready-filter-pty.test.ts \
	tests/core/interactive/board-tui-multi-move-pty.test.ts \
	tests/core/interactive/tui-task-list-order-pty.test.ts \
	tests/core/interactive/tui-agent-instructions-refresh-pty.test.ts \
	--timeout=30000
