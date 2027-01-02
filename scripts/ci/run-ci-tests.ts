import { bunSuites, requireSuites, testCommand, upgradeSuite } from "./test-suites.ts";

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
	"tests/integration/planning.test.ts",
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
	"tests/unit/quality-coverage.test.ts",
	"tests/integration/quality-providers.test.ts",
	"tests/integration/quality-native.test.ts",
	"tests/integration/quality-dashboard.test.ts",
	"tests/unit/quality-toolchains.test.ts",
	"tests/integration/coverage-history.test.ts",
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

function pass(name: string, files: readonly string[], args: string[], skipDom: boolean) {
	if (!files.length) throw new Error(`Empty test pass: ${name}`);
	requireSuites(files);
	return { name, files, args, env: { DEVKIT_TEST_SKIP_DOM_PRELOAD: skipDom ? "1" : null } };
}

export type TestPass = ReturnType<typeof pass>;

export async function testPlan(profile: string, args: string[]) {
	if (profile !== "full" && profile !== "platform") throw new Error(`Unknown CI test profile: ${profile}`);
	// Reject filters and additional paths that could change which suites are run.
	for (const arg of args) {
		if (!/^--(?:isolate|(?:parallel|timeout|max-concurrency)=\d+|reporter=junit|reporter-outfile=.+\.xml)$/.test(arg))
			throw new Error(`Unsupported profile argument (use test:focused for filters): ${arg}`);
	}
	const forwardedArguments = args.includes("--isolate") ? args : [...args, "--isolate"];
	if (profile === "platform") return [pass("platform", PLATFORM_CONTRACT_FILES, forwardedArguments, true)];
	// Bun's default test root is tests. Pass explicit engine paths in a separate
	// process so upstream Git and watcher fixtures run without the DOM preload.
	const engineTests = [upgradeSuite, ...bunSuites("engines/groma/tests")].sort().map((file) => `./${file}`);
	const allTestFiles = bunSuites("tests");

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
	const jsdomReference = /["'`]jsdom(?:\/|["'`])/;
	for (const file of allTestFiles) {
		if (jsdomReference.test(await Bun.file(file).text())) domTestFiles.add(file);
	}
	const parallelFiles = allTestFiles.filter((file) => !domTestFiles.has(file));
	const domFiles = allTestFiles.filter((file) => domTestFiles.has(file));

	// Serial processes need separate JUnit output, including on failure.
	const serialArguments = (name: string) =>
		forwardedArguments
			.filter((argument) => !argument.startsWith("--parallel"))
			.map((argument) =>
				argument.startsWith("--reporter-outfile=") ? argument.replace(/\.xml$/, `-${name}.xml`) : argument,
			);

	return [
		pass("architecture", engineTests, serialArguments("architecture"), true),
		pass("core", parallelFiles, forwardedArguments, true),
		pass("dom", domFiles, serialArguments("dom"), false),
	];
}

export async function runTests(plan: TestPass[]) {
	let status = 0;
	for (const pass of plan) {
		const { files, env } = testCommand(pass);
		const child = Bun.spawn([process.execPath, "test", ...files, ...pass.args], {
			stdin: "inherit",
			stdout: "inherit",
			stderr: "inherit",
			env,
		});
		const code = await child.exited;
		status ||= code;
	}
	return status;
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const profileArg = args.find((arg) => arg.startsWith("--profile="));
	const profile = profileArg?.slice("--profile=".length) ?? "full";
	const coverageArg = args.find((arg) => arg.startsWith("--coverage-dir="));
	const plan = await testPlan(
		profile,
		args.filter((arg) => arg !== profileArg && arg !== coverageArg && arg !== "--plan"),
	);
	if (args.includes("--plan")) console.log(JSON.stringify(plan));
	else if (coverageArg) {
		const directory = coverageArg.slice("--coverage-dir=".length);
		if (!directory.trim()) throw new Error("Specify a coverage directory.");
		const { runCoveredTests } = await import("./profile-coverage.ts");
		process.exit(await runCoveredTests(profile, plan, directory));
	} else process.exit(await runTests(plan));
}
