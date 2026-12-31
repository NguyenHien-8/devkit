const PLATFORM_CONTRACT_FILES = [
	// Filesystem, paths, locking, identity allocation, and real Git behavior.
	"tests/integration/atomic-task-create.test.ts",
	"tests/integration/auto-commit.test.ts",
	"tests/integration/devkit-directory.test.ts",
	"tests/unit/code-path.test.ts",
	"tests/integration/docs-recursive.test.ts",
	"tests/integration/duplicate-task-repair.test.ts",
	"tests/integration/external-storage.test.ts",
	"tests/integration/project-core.test.ts",
	"tests/integration/filesystem.test.ts",
	"tests/integration/find-devkit-root.test.ts",
	"tests/integration/git.test.ts",
	"tests/integration/git-certificate-trust.test.ts",
	"tests/integration/id-generation.test.ts",
	"tests/unit/markdown.test.ts",
	"tests/integration/stable-read.test.ts",
	"tests/unit/task-identity-index.test.ts",
	"tests/integration/task-watcher.test.ts",
	"tests/integration/worktree-refresh.test.ts",
	"tests/integration/worktree-task-id-allocation.test.ts",

	// Shipped CLI, executable resolution, and child-process boundaries.
	"tests/integration/agent-instructions.test.ts",
	"tests/cli/cli-quality.test.ts",
	"tests/cli/cli-continuity.test.ts",
	"tests/unit/quality-reports.test.ts",
	"tests/cli/cli-browser-port.test.ts",
	"tests/cli/cli-doctor.test.ts",
	"tests/cli/cli-init-create.test.ts",
	"tests/cli/cli-launcher.test.ts",
	"tests/cli/cli-data-schema.test.ts",
	"tests/cli/config-commands.test.ts",
	"tests/integration/offline-mode.test.ts",
	"tests/cli/resolveBinary.test.ts",
	"tests/integration/runtime-cwd.test.ts",
	"tests/integration/status-callback.test.ts",
	"tests/tui/unified-view-loading.test.ts",

	// Network and stdio lifecycle boundaries.
	"tests/cli/cli-json-watch.test.ts",
	"tests/cli/cli-pipe-output.test.ts",
	"tests/cli/watch-json.test.ts",
	"tests/api/server-browser-open.test.ts",
	"tests/api/server-hostname.test.ts",
	"tests/api/server-init.test.ts",
	"tests/api/server-assets.test.ts",
	"tests/api/server-project-files.test.ts",
] as const;

const profileArgument = process.argv.find((argument) => argument.startsWith("--profile="));
const profile = profileArgument?.slice("--profile=".length) ?? "full";
const forwardedArguments = process.argv
	.slice(2)
	.filter((argument) => argument !== profileArgument && argument !== "--plan");

if (profile !== "full" && profile !== "platform") {
	console.error(`Unknown CI test profile: ${profile}`);
	process.exit(2);
}

function pass(name: string, files: readonly string[], args: string[], skipDom: boolean) {
	if (!files.length) throw new Error("Empty test pass: " + name);
	return { name, files, args, env: { DEVKIT_TEST_SKIP_DOM_PRELOAD: skipDom ? "1" : null } };
}
async function testPlan() {
	if (profile === "platform") return [pass("platform", PLATFORM_CONTRACT_FILES, forwardedArguments, true)];
	// Bun's default test root is tests. Pass explicit engine paths in a separate
	// process so upstream Git and watcher fixtures run without the DOM preload.
	const engineTests = [
		"engines/groma/plugins/tests/scanner-upgrades.test.ts",
		...new Bun.Glob("engines/groma/tests/**/*.test.{ts,tsx}").scanSync(),
	]
		.map((file) => `./${file.replaceAll("\\", "/")}`)
		.sort();
	if (engineTests.length === 1) throw new Error("No architecture engine tests discovered");
	const allTestFiles = [...new Bun.Glob("tests/**/*.test.{ts,tsx}").scanSync()]
		.map((file) => file.replaceAll("\\", "/"))
		.sort();

	// Test files whose realms need the jsdom/react-dom preload must not run inside
	// `bun test --parallel` worker processes on Linux: the jsdom -> undici ->
	// node:assert import chain lazily constructs process.stderr per isolated
	// realm, and in a worker (whose stdio is a Bun socketpair) that construction
	// intermittently dies with an uncatchable "EEXIST: file already exists,
	// epoll_ctl", failing whole unrelated test files with "Cannot call describe()
	// after the test run has completed" (BACK-585). A plain single-process
	// `bun test --isolate` run has never shown the failure, so the full profile
	// runs these files in a separate non-parallel pass with the DOM preload, and
	// every other pass skips the preload via DEVKIT_TEST_SKIP_DOM_PRELOAD.
	// Files are detected by content: anything referencing jsdom, plus
	// react-dom-preload.test.ts, which loads jsdom through react-dom-preload.ts.
	const domTestFiles = new Set<string>(["tests/web/react-dom-preload.test.ts"]);
	const jsdomReference = /["']jsdom["']/;
	for (const file of allTestFiles) {
		if (jsdomReference.test(await Bun.file(file).text())) domTestFiles.add(file);
	}
	const parallelFiles = allTestFiles.filter((file) => !domTestFiles.has(file));
	const domFiles = allTestFiles.filter((file) => domTestFiles.has(file));

	// The DOM pass drops --parallel* (single process) and writes its own JUnit file.
	const domArguments = forwardedArguments
		.filter((argument) => !argument.startsWith("--parallel"))
		.map((argument) =>
			argument.startsWith("--reporter-outfile=") ? argument.replace(/\.xml$/, "-dom.xml") : argument,
		);

	return [
		pass(
			"architecture",
			engineTests,
			domArguments.map((arg) =>
				arg.startsWith("--reporter-outfile=") ? arg.replace(/-dom\.xml$/, "-architecture.xml") : arg,
			),
			true,
		),
		pass("core", parallelFiles, forwardedArguments, true),
		pass("dom", domFiles, domArguments, false),
	];
}
const plan = await testPlan();
if (process.argv.includes("--plan")) console.log(JSON.stringify(plan));
else {
	let status = 0;
	for (const { files, args, env } of plan) {
		const child = Bun.spawn([process.execPath, "test", ...files, ...args], {
			stdin: "inherit",
			stdout: "inherit",
			stderr: "inherit",
			env: { ...process.env, DEVKIT_TEST_SKIP_DOM_PRELOAD: env.DEVKIT_TEST_SKIP_DOM_PRELOAD ?? undefined },
		});
		const code = await child.exited;
		status ||= code;
	}
	process.exit(status);
}
