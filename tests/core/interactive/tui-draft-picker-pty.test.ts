import { describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Core } from "../../../src/app/index.ts";
import { serializeTask } from "../../../src/infrastructure/markdown/serializer.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createUniqueTestDir, initializeFilesystemTestProject, safeCleanup } from "../support/test-utils.ts";

const CLI_PATH = process.env.TUI_TEST_CLI_PATH?.trim() || getTestCliPath();
const CLI_RUNTIME = process.env.TUI_TEST_CLI_RUNTIME?.trim() ?? "bun";
const EXPECT_PATH = Bun.which("expect");
const RUN_INTERACTIVE_TUI_TESTS = process.env.RUN_INTERACTIVE_TUI_TESTS === "1";
const itInteractive = EXPECT_PATH && RUN_INTERACTIVE_TUI_TESTS ? it : it.skip;

describe("interactive draft picker collision guard", () => {
	itInteractive(
		"renders unrelated healthy drafts beside an unparsable twin",
		async () => {
			const TEST_DIR = createUniqueTestDir("test-draft-picker-pty");
			await mkdir(TEST_DIR, { recursive: true });
			try {
				const core = new Core(TEST_DIR);
				await initializeFilesystemTestProject(core, "Picker Collision Project");
				const draftsDir = join(TEST_DIR, "devkit", "drafts");
				await Bun.write(
					join(draftsDir, "draft-1 - Alpha.md"),
					serializeTask({
						id: "DRAFT-1",
						title: "Alpha",
						status: "Draft",
						assignee: [],
						createdDate: "2026-08-24 10:00",
						labels: [],
						dependencies: [],
					}),
				);
				// The padded twin is unparsable: its numeric identity must still block the picker.
				await Bun.write(join(draftsDir, "draft-01 - Alpha.md"), "---\nid: [oops\ntitle: Alpha\n---\nbroken");

				const command = [CLI_RUNTIME, CLI_PATH]
					.filter(Boolean)
					.map((word) => `{${word}}`)
					.join(" ");
				const script = `log_user 1\nspawn ${command} draft edit\nset timeout 15\nsleep 3\nsend "\\x03"\nexpect {\n\teof {}\n\ttimeout { exit 2 }\n}`;
				const proc = Bun.spawnSync({
					cmd: ["expect", "-c", script],
					env: { ...process.env, TERM: "xterm", DEVKIT_CWD: TEST_DIR },
					stdout: "pipe",
					stderr: "pipe",
				});
				expect(proc.exitCode).toBe(0);
				const output = `${proc.stdout.toString()}${proc.stderr.toString()}`;
				// The pty interleaves frame borders and split SGR tails between bytes, so reduce
				// aggressively before asserting: the picker must render its choices even though an
				// unparsable padded twin occupies the same numeric identity.
				const cleaned = output
					.replace(/[\r\n]/g, "")
					.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g"), "");
				const letters = cleaned.replace(/[^A-Za-z0-9]/g, "").replace(/[0-9]+m/g, "");
				expect(letters).toContain("Selecttasktoedit");
				expect(letters).toContain("DRAFT1Alpha");
				expect(letters).not.toContain("isambiguous");
			} finally {
				await safeCleanup(TEST_DIR);
			}
		},
		{ timeout: 30_000 },
	);
});
