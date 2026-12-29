const PLATFORM_CONTRACT_FILES = [
	// Filesystem, paths, locking, identity allocation, and real Git behavior.
	"tests/core/atomic-task-create.test.ts",
	"tests/core/auto-commit.test.ts",
	"tests/core/devkit-directory.test.ts",
	"tests/core/code-path.test.ts",
	"tests/core/docs-recursive.test.ts",
	"tests/core/duplicate-task-repair.test.ts",
	"tests/core/filesystem.test.ts",
	"tests/core/find-devkit-root.test.ts",
	"tests/core/git.test.ts",
	"tests/core/git-certificate-trust.test.ts",
	"tests/core/id-generation.test.ts",
	"tests/core/markdown.test.ts",
	"tests/core/stable-read.test.ts",
	"tests/core/task-identity-index.test.ts",
	"tests/core/task-watcher.test.ts",
	"tests/core/worktree-refresh.test.ts",
	"tests/core/worktree-task-id-allocation.test.ts",

	// Shipped CLI, executable resolution, and child-process boundaries.
	"tests/core/agent-instructions.test.ts",
	"tests/core/cli-browser-port.test.ts",
	"tests/core/cli-doctor.test.ts",
	"tests/core/cli-init-create.test.ts",
	"tests/core/cli-launcher.test.ts",
	"tests/core/cli-upgrade-v1.test.ts",
	"tests/core/config-commands.test.ts",
	"tests/core/offline-mode.test.ts",
	"tests/core/resolveBinary.test.ts",
	"tests/core/runtime-cwd.test.ts",
	"tests/core/status-callback.test.ts",
	"tests/core/unified-view-loading.test.ts",

	// Network and stdio lifecycle boundaries.
	"tests/core/cli-json-watch.test.ts",
	"tests/core/cli-pipe-output.test.ts",
	"tests/core/watch-json.test.ts",
	"tests/core/server-browser-open.test.ts",
	"tests/core/server-hostname.test.ts",
	"tests/core/server-init.test.ts",
	"tests/core/server-assets.test.ts",
	"tests/core/server-project-files.test.ts",
] as const;

const profileArgument = process.argv.find((argument) => argument.startsWith("--profile="));
const profile = profileArgument?.slice("--profile=".length) ?? "full";
const forwardedArguments = process.argv.slice(2).filter((argument) => argument !== profileArgument);

if (profile !== "full" && profile !== "platform") {
	console.error(`Unknown CI test profile: ${profile}`);
	process.exit(2);
}

async function runBunTest(
	files: readonly string[],
	args: readonly string[],
	options: { skipDomPreload: boolean },
): Promise<number> {
	const child = Bun.spawn([process.execPath, "test", ...files, ...args], {
		stdin: "inherit",
		stdout: "inherit",
		stderr: "inherit",
		env: options.skipDomPreload ? { ...process.env, DEVKIT_TEST_SKIP_DOM_PRELOAD: "1" } : process.env,
	});
	return await child.exited;
}

if (profile === "platform") {
	process.exit(await runBunTest(PLATFORM_CONTRACT_FILES, forwardedArguments, { skipDomPreload: true }));
}

// Bun's default test root is tests/core. Pass explicit engine paths in a separate
// process so upstream Git and watcher fixtures run without the DOM preload.
const engineTests = [...new Bun.Glob("engines/groma/tests/**/*.test.{ts,tsx}").scanSync()]
	.map((file) => `./${file.replaceAll("\\", "/")}`)
	.sort();
if (!engineTests.length) throw new Error("No architecture engine tests discovered");
const allTestFiles = [...new Bun.Glob("tests/core/**/*.test.{ts,tsx}").scanSync()]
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
const domTestFiles = new Set<string>(["tests/core/react-dom-preload.test.ts"]);
const jsdomReference = /["']jsdom["']/;
for (const file of allTestFiles) {
	if (jsdomReference.test(await Bun.file(file).text())) domTestFiles.add(file);
}
const parallelFiles = allTestFiles.filter((file) => !domTestFiles.has(file));
const domFiles = allTestFiles.filter((file) => domTestFiles.has(file));

// The DOM pass drops --parallel* (single process) and writes its own JUnit file.
const domArguments = forwardedArguments
	.filter((argument) => !argument.startsWith("--parallel"))
	.map((argument) => (argument.startsWith("--reporter-outfile=") ? argument.replace(/\.xml$/, "-dom.xml") : argument));

const engineExit = await runBunTest(
	engineTests,
	domArguments.map((arg) =>
		arg.startsWith("--reporter-outfile=") ? arg.replace(/-dom\.xml$/, "-architecture.xml") : arg,
	),
	{ skipDomPreload: true },
);
const parallelExit = await runBunTest(parallelFiles, forwardedArguments, { skipDomPreload: true });
const domExit = await runBunTest(domFiles, domArguments, { skipDomPreload: false });
process.exit(engineExit || parallelExit || domExit);
