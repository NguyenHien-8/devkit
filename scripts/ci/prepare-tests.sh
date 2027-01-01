#!/usr/bin/env bash
set -euo pipefail

bundle_cli() {
	DEVKIT_BUILD_OUTDIR="$RUNNER_TEMP/devkit-test-cli" bun scripts/build/build.ts
}

case "${1:-}" in
	platform)
		bundle_cli
		exit
		;;
	full) ;;
	*)
		echo "Expected a full or platform test profile" >&2
		exit 2
		;;
esac

verify_nix() {
	npm install --global --strict-ssl=true --cafile="$SSL_CERT_FILE" npm@12.2.3
	bun scripts/ci/tooling-coverage.ts "$RUNNER_TEMP/tooling-coverage"
	bun run update-nix:ci
	git diff --exit-code -- bun.nix
}

# Start all four before waiting. A bare wait would hide individual failures.
verify_nix &
nix=$!
bun run check:types &
types=$!
bun run check &
lint=$!
bundle_cli &
bundle=$!

status=0
check_result() {
	if ! wait "$1"; then
		echo "::error::$2 failed" >&2
		status=1
	fi
}

check_result "$nix" "Tooling and Nix lock verification"
check_result "$types" "Type checking"
check_result "$lint" "Formatting and lint"
check_result "$bundle" "CLI bundle"
exit "$status"
