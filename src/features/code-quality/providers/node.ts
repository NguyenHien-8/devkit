import { binary, counts, fileArg, input, native, output, present } from "./native.ts";
export const node = native(
	"node",
	"node",
	["javascript", "typescript"],
	"Node 22–26 with node:test and the built-in LCOV reporter",
	[22, 26],
	(p) => present(p, ".node-version", ".nvmrc", "package-lock.json", "npm-shrinkwrap.json"),
	async (p, q, c) => {
		const bin = await binary(p, "node", ["node_modules/node/bin/node", "node_modules/node/bin/node.exe"]);
		if (!bin) return;
		const pin = present(p, ".node-version") ? ".node-version" : present(p, ".nvmrc") ? ".nvmrc" : undefined;
		const pinned = pin ? (await input(p, pin)).trim().replace(/^v/, "") : undefined;
		const args = [
			"--test-reporter=tap",
			"--test-reporter-destination=stdout",
			...(c
				? [
						"--experimental-test-coverage",
						"--test-reporter=lcov",
						"--test-reporter-destination=" + output + "/lcov.info",
					]
				: []),
			"--test",
			...(await fileArg(p, q.file)),
		];
		return {
			bin,
			pinned,
			native: {
				steps: [{ phase: "test", bin, args }],
				env: { NODE_V8_COVERAGE: null, NODE_OPTIONS: null, NODE_DISABLE_COMPILE_CACHE: "1" },
				inputs: ["package.json", "package-lock.json", "tsconfig.json", ...(pin ? [pin] : [])],
				report: { format: "lcov", file: "lcov.info" },
			},
		};
	},
	({ stdout }) => {
		const value = (key: string) => {
			const matches = [...stdout.matchAll(new RegExp("^# " + key + " (\\d+)\\r?$", "gm"))];
			if (matches.length !== 1) throw Error("Incomplete TAP totals.");
			return Number(matches[0]?.[1]);
		};
		const passed = value("pass");
		const failed = value("fail");
		const skipped = value("skipped");
		const todo = value("todo");
		if (value("cancelled") || passed + failed + skipped + todo !== value("tests"))
			throw Error("Incomplete TAP execution.");
		return counts(passed, failed, skipped, todo);
	},
	undefined,
	true,
);

export function vitest(engine: "v8" | "istanbul") {
	return native(
		"vitest-" + engine,
		"vitest",
		["javascript", "typescript"],
		"Local Vitest 3–4 and matching @vitest/coverage-" + engine + " with Node 22–26",
		[3, 4],
		(p) =>
			present(p, "node_modules/vitest/package.json") &&
			present(p, "node_modules/@vitest/coverage-" + engine + "/package.json"),
		async (p, q, c) => {
			const bin = await binary(p, "node");
			const pkg = "node_modules/vitest/";
			const plugin = "node_modules/@vitest/coverage-" + engine + "/package.json";
			if (!bin || !present(p, pkg + "vitest.mjs") || (c && !present(p, plugin))) return;
			const entry = pkg + "vitest.mjs";
			await input(p, entry);
			const pinned = JSON.parse(await input(p, pkg + "package.json")).version;
			if (typeof pinned !== "string" || (c && JSON.parse(await input(p, plugin)).version !== pinned)) return;
			const args = [
				entry,
				"run",
				"--reporter=json",
				"--no-watch",
				"--no-cache",
				...(c
					? [
							"--coverage.enabled",
							"--coverage.provider=" + engine,
							"--coverage.reporter=json",
							"--coverage.reportsDirectory=" + output + "/reports",
						]
					: []),
				...(await fileArg(p, q.file)),
			];
			return {
				bin,
				pinned,
				native: {
					steps: [{ phase: "test", bin, args }],
					probes: [{ bin, args: ["--version"], pattern: "^v2[2-6]\\." }],
					env: { CI: "true", npm_config_offline: "true", VITEST_SKIP_INSTALL_CHECKS: "1" },
					inputs: [entry, pkg + "package.json", plugin, "package.json", "vitest.config.ts", "vite.config.ts"],
					report: { format: "istanbul", file: "reports/coverage-final.json" },
				},
			};
		},
		({ stdout, exitCode }) => {
			const data = JSON.parse(stdout);
			const tests = data.testResults.flatMap((r: { assertionResults: unknown[] }) => r.assertionResults);
			const n = (status: string) => tests.filter((t: { status: string }) => t.status === status).length;
			if (
				data.success !== (exitCode === 0) ||
				data.numTotalTests !== tests.length ||
				n("passed") !== data.numPassedTests ||
				n("failed") !== data.numFailedTests ||
				n("pending") + n("skipped") + n("todo") + n("passed") + n("failed") !== tests.length
			)
				throw Error("Invalid Vitest results.");
			return counts(n("passed"), n("failed"), n("pending") + n("skipped"), n("todo"));
		},
		["node_modules/vitest/vitest.mjs", "--version"],
	);
}
