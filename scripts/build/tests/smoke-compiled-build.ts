import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { noticeFiles } from "../../../shared/distribution-notices.ts";
import { DEVKIT_DATA_VERSION } from "../../../src/shared/constants/index.ts";

const executablePath = process.argv[2];
const expectedVersion = process.argv[3];

if (!executablePath || !expectedVersion) {
	throw new Error("Usage: bun scripts/build/tests/smoke-compiled-build.ts <executable-path> <expected-version>");
}

const executable = resolve(executablePath);
const operationTimeout = process.platform === "win32" ? 16000 : 8000;
// Export also starts the WASM renderer and rasterizes a PNG per theme on cold runners.
const architectureExportTimeout = 60000;
const webKitStartTimeout = 60000;

function assert(condition: unknown, message: string): asserts condition {
	if (!condition) {
		throw new Error(message);
	}
}

type CapturedFailure = { error: unknown };
type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown };

function settle<T>(operation: Promise<T>): Promise<Outcome<T>> {
	return operation.then(
		(value) => ({ ok: true, value }),
		(error: unknown) => ({ ok: false, error }),
	);
}

async function unwrapOutcome<T>(
	operation: Promise<Outcome<T>>,
	label: string,
	timeoutMs = operationTimeout,
): Promise<T> {
	const outcome = await withTimeout(operation, label, timeoutMs, () => "");
	if (!outcome.ok) {
		throw outcome.error;
	}
	return outcome.value;
}

function throwAfterCleanup(
	label: string,
	operationFailure: CapturedFailure | undefined,
	cleanupFailures: Error[],
	diagnostics = "",
): void {
	const failures = [...(operationFailure ? [operationFailure.error] : []), ...cleanupFailures].map((error) =>
		error instanceof Error ? error : new Error(String(error)),
	);
	if (failures.length === 0) {
		return;
	}

	const message = `${label} failed.${diagnostics ? `\n${diagnostics}` : ""}`;
	if (failures.length === 1) {
		throw new Error(message, { cause: failures[0] });
	}
	throw new AggregateError(failures, message);
}

async function captureCleanupFailure(
	cleanupFailures: Error[],
	label: string,
	cleanup: () => Promise<void>,
): Promise<void> {
	try {
		await cleanup();
	} catch (error) {
		cleanupFailures.push(new Error(label, { cause: error }));
	}
}

function withTimeout<T>(operation: Promise<T>, label: string, timeoutMs: number, details: () => string): Promise<T> {
	return new Promise((resolveOperation, reject) => {
		const timer = setTimeout(() => {
			reject(new Error(`${label} timed out after ${timeoutMs}ms.${details()}`));
		}, timeoutMs);

		operation.then(
			(value) => {
				clearTimeout(timer);
				resolveOperation(value);
			},
			(error: unknown) => {
				clearTimeout(timer);
				reject(error);
			},
		);
	});
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function findAvailablePort(): Promise<number> {
	return new Promise((resolvePort, reject) => {
		const server = createServer();
		server.on("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			if (!address || typeof address === "string") {
				server.close(() => reject(new Error("Unable to allocate test port.")));
				return;
			}
			server.close(() => resolvePort(address.port));
		});
	});
}

async function run(
	executableAndArgs: string[],
	cwd = process.cwd(),
	expectedResult: "success" | "failure" = "success",
	exitTimeout = operationTimeout,
): Promise<string> {
	const child = Bun.spawn(executableAndArgs, {
		cwd,
		stderr: "pipe",
		stdout: "pipe",
	});
	const stdoutResult = settle(new Response(child.stdout).text());
	const stderrResult = settle(new Response(child.stderr).text());
	let childExited = false;
	const exited = settle(child.exited).then((outcome) => {
		childExited = true;
		return outcome;
	});

	let operationFailure: CapturedFailure | undefined;
	try {
		const exitCode = await unwrapOutcome(exited, `${executableAndArgs.join(" ")} exit`, exitTimeout);
		assert(
			expectedResult === "success" ? exitCode === 0 : exitCode !== 0,
			`${executableAndArgs.join(" ")} exited with ${exitCode}.`,
		);
	} catch (error) {
		operationFailure = { error };
	}

	const cleanupFailures: Error[] = [];
	if (!childExited) {
		await captureCleanupFailure(cleanupFailures, `Failed to stop ${executableAndArgs.join(" ")}.`, async () => {
			child.kill("SIGKILL");
		});
	}
	await captureCleanupFailure(
		cleanupFailures,
		`${executableAndArgs.join(" ")} did not reach terminal state.`,
		async () => {
			await unwrapOutcome(exited, `${executableAndArgs.join(" ")} close`);
		},
	);

	let stdout = "";
	let stderr = "";
	await captureCleanupFailure(cleanupFailures, `Failed to read ${executableAndArgs.join(" ")} stdout.`, async () => {
		stdout = await unwrapOutcome(stdoutResult, `${executableAndArgs.join(" ")} stdout`);
	});
	await captureCleanupFailure(cleanupFailures, `Failed to read ${executableAndArgs.join(" ")} stderr.`, async () => {
		stderr = await unwrapOutcome(stderrResult, `${executableAndArgs.join(" ")} stderr`);
	});
	throwAfterCleanup(
		`Compiled CLI command ${executableAndArgs.join(" ")}`,
		operationFailure,
		cleanupFailures,
		[`stdout:\n${stdout}`, `stderr:\n${stderr}`].join("\n"),
	);
	return stdout;
}

async function waitForHttp(url: string, isServerExited: () => boolean, timeoutMs: number): Promise<Response> {
	const deadline = Date.now() + timeoutMs;
	let lastError: unknown;

	while (Date.now() < deadline) {
		if (isServerExited()) {
			throw new Error("Compiled browser server exited before responding.");
		}

		try {
			const remainingMs = Math.max(1, deadline - Date.now());
			const response = await fetch(url, { signal: AbortSignal.timeout(Math.min(1000, remainingMs)) });
			if (response.ok) {
				return response;
			}
			lastError = new Error(`Unexpected status ${response.status}`);
		} catch (error) {
			lastError = error;
		}

		await sleep(100);
	}

	throw new Error(`Timed out waiting for ${url}: ${String(lastError)}`);
}

function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
	return fetch(url, { ...init, signal: AbortSignal.timeout(operationTimeout) });
}

async function assertTaskRendered(view: Bun.WebView, url: string, title: string): Promise<void> {
	const waitForTitle = async () => {
		await view.navigate(url);
		// The static export also contains the title in a script before the app starts.
		while (!(await view.evaluate<string>("document.body.innerText")).includes(title)) {
			await sleep(50);
		}
	};
	await withTimeout(waitForTitle(), `Rendering "${title}" at ${url}`, operationTimeout, () => "");
}

const helpOutput = await run([executable, "--help"]);
assert(
	helpOutput.includes("DevKit - Markdown-native task and project management CLI"),
	"Compiled CLI help is missing its title.",
);

const versionOutput = (await run([executable, "--version"])).trim();
assert(versionOutput === expectedVersion, `Expected compiled version ${expectedVersion}, received ${versionOutput}.`);

// Exercise the compiled worker, local package resolution and WASM offline.
async function verifyScanner(root: string) {
	await run(["git", "init", "--quiet"], root);
	const dependency = join(root, "plugin/node_modules/scan-evidence");
	await mkdir(dependency, { recursive: true });
	await writeFile(
		join(dependency, "package.json"),
		JSON.stringify({
			name: "scan-evidence",
			version: "1.0.0",
			type: "module",
			exports: "./evidence.js",
		}),
	);
	await writeFile(
		join(dependency, "evidence.js"),
		`import 'node:vm'; new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0]));
    export default {
      schemaVersion: 1,
      scanner: { id: 'local', technology: 'fixture', engine: 'fixture', engineVersion: '1' },
      roots: [{ id: 'sample', kind: 'package', name: 'Sample', file: 'package.json' }],
      files: [{ file: 'probe.local', roots: ['sample'], symbols: [] }], diagnostics: [],
    }`,
	);
	await writeFile(
		join(root, "plugin/package.json"),
		JSON.stringify({
			name: "local-scanner",
			version: "1.0.0",
			type: "module",
			groma: { scanner: { id: "local", entry: "./scanner.js", include: ["*.local"] } },
		}),
	);
	await writeFile(
		join(root, "plugin/scanner.js"),
		"import evidence from 'scan-evidence'; export default { id: 'local', async scan() { return evidence } }",
	);
	await writeFile(join(root, "package.json"), '{ "name": "sample" }');
	await writeFile(join(root, "probe.local"), "source for the local scanner");

	const config = join(root, "groma/config.json");
	await writeFile(config, JSON.stringify({ scanners: [{ id: "local", source: "./plugin", include: ["*.local"] }] }));
	try {
		const preview = await run([executable, "architecture", "scan", "--preview"], root);
		assert(preview.includes("unassigned: probe.local"), `Unexpected ownership for a bare file: ${preview}`);
		// Only a declared runtime entry should establish the probe's execution boundary.
		await writeFile(
			join(root, "plugin/scanner.js"),
			`import evidence from 'scan-evidence';
			export default { id: 'local', async scan() {
				return { ...evidence, entryPoints: [
					{ file: 'probe.local', declaration: 'package.json', name: 'Runtime', files: ['probe.local'] }
				] }
			} }`,
		);
		const summary = await run([executable, "architecture", "scan"], root);
		const owner = await run([executable, "architecture", "view", "probe.local", "--plain"], root);
		assert(/probe\s+component\s+Probe/.test(owner), `Compiled scanner did not record ownership ${summary} ${owner}`);
	} finally {
		await writeFile(config, '{"scanners":[]}');
	}
}

const smokeRoot = await mkdtemp(join(tmpdir(), "devkit-compiled-smoke-"));
let smokeFailure: CapturedFailure | undefined;
try {
	// Refuse unversioned data before a destructive command can run.
	const oldProject = join(smokeRoot, "incompatible");
	const oldArchive = join(oldProject, "devkit/archive/tasks");
	const finished = "---\nid: TASK-1\ntitle: Shipped\nstatus: Done\n---\n";
	await mkdir(oldArchive, { recursive: true });
	await writeFile(join(oldProject, "devkit/config.yml"), "project_name: Incompatible\nfilesystem_only: true\n");
	await writeFile(join(oldArchive, "task-1 - Shipped.md"), finished);
	await run([executable, "task", "delete", "1"], oldProject, "failure");
	assert(
		(await readFile(join(oldArchive, "task-1 - Shipped.md"), "utf8")) === finished,
		"An incompatible record was changed.",
	);

	// Bun source strips the first "--"; the packaged executable passes it to Commander.
	const workspaceRoot = join(smokeRoot, "workspace");
	await mkdir(join(workspaceRoot, "devkit"), { recursive: true });
	const legacyConfig = join(workspaceRoot, "devkit/config.yml");
	const configBefore = `project_name: Workspace caller\ndevkit_data_version: ${DEVKIT_DATA_VERSION}\nmilestones: ["Legacy release"]\n`;
	await writeFile(legacyConfig, configBefore);
	await writeFile(join(workspaceRoot, "devkit-workspace.yml"), "projects: {}\n");
	await run([executable, "--", "workspace", "list"], workspaceRoot);
	assert((await readFile(legacyConfig, "utf8")) === configBefore, "Listing the workspace migrated its caller.");

	await run([executable, "init", "Compiled Smoke", "--defaults", "--no-git"], smokeRoot);
	// Bun's native compiler can render imported Markdown as HTML even when the JS bundle keeps it as text.
	const instructions = await readFile(join(smokeRoot, "AGENTS.md"), "utf8");
	assert(instructions.includes("`devkit agent-instructions`"), "Init did not install Markdown instructions.");
	const guide = await run([executable, "agent-instructions", "task-creation"], smokeRoot);
	assert(/^#+ /.test(guide), "The packaged agent guide is not Markdown.");
	await run(
		[executable, "task", "create", "Packaged task", "--description", "Persisted", "--priority", "high"],
		smokeRoot,
	);
	const tasksDirectory = join(smokeRoot, "devkit/tasks");
	const taskFiles = (await readdir(tasksDirectory)).filter((file) => file.endsWith(".md"));
	assert(taskFiles.length === 1, "Task creation did not persist one Markdown file.");
	const stored = await readFile(join(tasksDirectory, taskFiles[0] as string), "utf8");
	const taskId = /^id:\s*(\S+)$/m.exec(stored)?.[1];
	assert(taskId, "The saved task has no ID.");
	const detail = JSON.parse(await run([executable, "task", "view", taskId, "--json"], smokeRoot));
	assert(detail.task.description === "Persisted" && detail.task.priority === "high", "Task frontmatter was not read.");
	const list = JSON.parse(await run([executable, "task", "list", "--json"], smokeRoot));
	assert(list.tasks.length === 1 && list.tasks[0].id === taskId, "Task listing did not return the saved task.");
	await run(
		[executable, "task", "edit", taskId, "--title", "Updated packaged task", "--priority", "medium"],
		smokeRoot,
	);
	const edited = JSON.parse(await run([executable, "task", "view", taskId, "--json"], smokeRoot));
	assert(
		edited.task.title === "Updated packaged task" && edited.task.priority === "medium",
		"The task edit did not persist its title and metadata.",
	);

	await mkdir(join(smokeRoot, "groma"));
	await writeFile(join(smokeRoot, "groma/index.md"), '---\nokf_version: "0.3"\n---\n');
	await writeFile(
		join(smokeRoot, "groma/project.md"),
		"---\ntype: Groma Project\ntitle: Compiled Map\ngroma:\n  profile: architecture\n---\nSample architecture\n",
	);
	await writeFile(join(smokeRoot, "groma/config.json"), '{"scanners":[]}');
	const scannerRoot = join(smokeRoot, "scanner-fixture");
	await mkdir(join(scannerRoot, "groma"), { recursive: true });
	for (const file of ["index.md", "project.md"])
		await writeFile(join(scannerRoot, "groma", file), await readFile(join(smokeRoot, "groma", file)));
	await verifyScanner(scannerRoot);
	const architectureGuide = await run([executable, "architecture", "agent-instructions", "devkit"], smokeRoot);
	assert(architectureGuide.includes("devkit task edit"), "Missing embedded DevKit task guide");
	for (const [, cli] of architectureGuide.matchAll(/(?:^|`)([\w.-]+)\s+task\s+(?:create|view|edit)\b/gm)) {
		assert(cli === "devkit", "Embedded guide references an unexpected task CLI");
	}
	const map = await run([executable, "architecture", "view", "--plain"], smokeRoot);
	assert(map.includes("Compiled Map"), "Architecture CLI failed to read the OKF project");
	const plugins = await run([executable, "architecture", "plugin", "list", "--max-count", "1"], smokeRoot);
	assert(
		plugins.includes("Next: devkit architecture plugin list --max-count 1 --skip 1"),
		"Invalid architecture pagination",
	);
	const exportStarted = performance.now();
	await run([executable, "architecture", "export", "map"], smokeRoot, "success", architectureExportTimeout);
	console.log(`Architecture export completed in ${Math.round(performance.now() - exportStarted)}ms`);
	const exportedMap = await readFile(join(smokeRoot, "map/index.html"), "utf8");
	assert(exportedMap.includes("<html"), "Architecture export failed");
	const exportedNotices: string[] = [];
	for (const file of noticeFiles) {
		const notice = (await readFile(join(".github/license", file), "utf8")).trim().replaceAll("\r\n", "\n");
		exportedNotices.push(notice);
		assert(notice && exportedMap.replaceAll("\r\n", "\n").includes(notice), `Missing exported notice: ${file}`);
	}
	for (const theme of ["devkit-light", "devkit-dark"]) {
		const cover = await readFile(join(smokeRoot, "map", `cover-${theme}.png`));
		assert(cover.subarray(0, 8).toString("hex") === "89504e470d0a1a0a", `Invalid exported cover for ${theme}`);
	}

	await run([executable, "browser", "export", "site", "--tasks"], smokeRoot);
	const snapshot = await readFile(join(smokeRoot, "site", "index.html"), "utf8");
	for (const notice of exportedNotices)
		assert(snapshot.replaceAll("\r\n", "\n").includes(notice), "Missing browser export notice");
	assert(snapshot.includes(edited.task.title), "The exported browser is missing the saved task.");

	const port = await findAvailablePort();
	const browserServer = Bun.spawn([executable, "browser", "--no-open", "--non-interactive", "--port", String(port)], {
		cwd: smokeRoot,
		stderr: "pipe",
		stdout: "ignore",
	});
	let browserServerExited = false;
	const browserStderr = settle(new Response(browserServer.stderr).text());
	const browserExited = settle(browserServer.exited).then((outcome) => {
		browserServerExited = true;
		return outcome;
	});

	let browserFailure: CapturedFailure | undefined;
	try {
		const baseUrl = `http://127.0.0.1:${port}`;
		const htmlResponse = await waitForHttp(`${baseUrl}/`, () => browserServerExited, operationTimeout);
		const architecture = `${baseUrl}/plugins/groma`;
		const ready = await fetchWithTimeout(`${architecture}/ready`);
		assert(ready.status === 204, "Embedded architecture router failed to start");
		const world = await fetchWithTimeout(`${architecture}/world.json`);
		assert(world.ok && (await world.json()), "Architecture map unavailable");
		const renderer = await fetchWithTimeout(`${architecture}/render.js`);
		assert(renderer.ok && (await renderer.text()).length > 1000, "Missing architecture renderer");
		assert(
			htmlResponse.headers.get("cache-control") === "no-store, max-age=0, must-revalidate",
			"Compiled browser HTML is missing its no-store cache policy.",
		);

		const html = await htmlResponse.text();
		const stylesheetPath = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/)?.[1];
		const scriptPath = html.match(/<script type="module"[^>]*src="([^"]+)"/)?.[1];
		const faviconPath = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1];
		const stylesheetUrl = new URL(stylesheetPath ?? "", `${baseUrl}/`);
		const scriptUrl = new URL(scriptPath ?? "", `${baseUrl}/`);
		const faviconUrl = new URL(faviconPath ?? "", `${baseUrl}/`);

		assert(/^\/chunk-[a-z0-9]+\.css$/.test(stylesheetUrl.pathname), `Invalid stylesheet path: ${stylesheetPath}`);
		assert(/^\/chunk-[a-z0-9]+\.js$/.test(scriptUrl.pathname), `Invalid script path: ${scriptPath}`);
		assert(/^\/favicon-[a-z0-9]+\.png$/.test(faviconUrl.pathname), `Invalid favicon path: ${faviconPath}`);

		const stylesheetResponse = await fetchWithTimeout(stylesheetUrl.href);
		assert(stylesheetResponse.status === 200, `Stylesheet returned ${stylesheetResponse.status}.`);
		assert(
			stylesheetResponse.headers.get("content-type")?.includes("text/css"),
			`Unexpected stylesheet content type: ${stylesheetResponse.headers.get("content-type")}`,
		);
		const stylesheet = await stylesheetResponse.text();
		assert(stylesheet.includes(".flex{display:flex}"), "Compiled stylesheet is missing Tailwind utilities.");
		assert(stylesheet.includes(".wmde-markdown"), "Compiled stylesheet is missing Markdown editor styles.");
		// The typefaces travel inside the stylesheet, so the browser never requests a font, and the full
		// text of their license must survive minification.
		const fontFaces = stylesheet.match(/@font-face\{[^}]*\}/g) ?? [];
		for (const family of ["Geist", "Geist Mono"]) {
			const embedsFamily = fontFaces.some(
				(face) =>
					new RegExp(`font-family:"?${family}"?[;}]`).test(face) && face.includes("src:url(data:font/woff2;base64,"),
			);
			assert(embedsFamily, `Compiled stylesheet does not embed the ${family} font.`);
		}
		assert(
			stylesheet.includes("SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007"),
			"Compiled stylesheet is missing the full font license text.",
		);

		const scriptResponse = await fetchWithTimeout(scriptUrl.href, { method: "HEAD" });
		assert(scriptResponse.status === 200, `Browser script returned ${scriptResponse.status}.`);
		assert(
			scriptResponse.headers.get("content-type")?.includes("text/javascript"),
			`Unexpected script content type: ${scriptResponse.headers.get("content-type")}`,
		);

		const faviconResponse = await fetchWithTimeout(faviconUrl.href, { method: "HEAD" });
		assert(faviconResponse.status === 200, `Favicon returned ${faviconResponse.status}.`);
		assert(
			faviconResponse.headers.get("content-type")?.includes("image/png"),
			`Unexpected favicon content type: ${faviconResponse.headers.get("content-type")}`,
		);

		// WebKit ships with macOS. Other platforms need a separate browser driver.
		if (process.platform === "darwin") {
			using view = new Bun.WebView({ width: 1280, height: 800 });
			// WebKit's first start on a new CI machine can take many seconds. Finish it here, so the limit in
			// assertTaskRendered covers only the DevKit pages. This longer limit only catches a start that hangs.
			await withTimeout(view.navigate("about:blank"), "Starting WebKit", webKitStartTimeout, () => "");
			await assertTaskRendered(view, `${baseUrl}/tasks`, edited.task.title);
			using site = Bun.serve({
				hostname: "127.0.0.1",
				port: 0,
				fetch(request) {
					const file = basename(new URL(request.url).pathname) || "index.html";
					return new Response(Bun.file(join(smokeRoot, "site", file)));
				},
			});
			await assertTaskRendered(view, new URL("#/tasks", site.url).href, edited.task.title);
		}
	} catch (error) {
		browserFailure = { error };
	}

	const browserCleanupFailures: Error[] = [];
	if (!browserServerExited) {
		await captureCleanupFailure(browserCleanupFailures, "Failed to stop compiled browser server.", async () => {
			browserServer.kill("SIGKILL");
		});
	}
	await captureCleanupFailure(browserCleanupFailures, "Compiled browser server did not exit cleanly.", async () => {
		await unwrapOutcome(browserExited, "compiled browser close");
	});
	let browserStderrOutput = "";
	await captureCleanupFailure(browserCleanupFailures, "Failed to read compiled browser stderr.", async () => {
		browserStderrOutput = await unwrapOutcome(browserStderr, "compiled browser stderr");
	});
	throwAfterCleanup(
		"Compiled browser smoke check",
		browserFailure,
		browserCleanupFailures,
		browserStderrOutput ? `stderr:\n${browserStderrOutput}` : "",
	);

	// A real filesystem write failure must be reported to callers with a nonzero exit.
	await rm(tasksDirectory, { recursive: true });
	await writeFile(tasksDirectory, "This file blocks the task directory.");
	await run([executable, "task", "create", "Cannot save"], smokeRoot, "failure");
} catch (error) {
	smokeFailure = { error };
}

const fixtureCleanupFailures: Error[] = [];
await captureCleanupFailure(fixtureCleanupFailures, "Failed to remove compiled smoke project.", async () => {
	await rm(smokeRoot, { recursive: true, force: true });
});
throwAfterCleanup("Compiled build smoke checks", smokeFailure, fixtureCleanupFailures);

console.log(`Compiled build smoke checks passed for ${executable}.`);
