#!/usr/bin/env bash
set -euo pipefail

if ! command -v expect >/dev/null 2>&1; then
	echo "Interactive TUI tests require expect." >&2
	exit 1
fi

echo "Running interactive TUI tests with expect..."
RUN_INTERACTIVE_TUI_TESTS=1 bun test \
	src/test/tui-interactive-editor-handoff.test.ts \
	src/test/tui-draft-picker-pty.test.ts \
	src/test/tui-ready-filter-pty.test.ts \
	src/test/board-tui-multi-move-pty.test.ts \
	src/test/tui-task-list-order-pty.test.ts \
	src/test/tui-agent-instructions-refresh-pty.test.ts \
	--timeout=30000
