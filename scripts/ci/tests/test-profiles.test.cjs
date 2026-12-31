const { it } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { globSync } = require("node:fs");
const { resolve } = require("node:path");

const cwd = resolve(__dirname, "../../..");
const plan = (...args) => JSON.parse(execFileSync("bun", args, { cwd, encoding: "utf8" }));
const paths = (pattern) =>
	globSync(pattern, { cwd })
		.map((file) => file.replaceAll("\\", "/"))
		.sort();

it("shares profile discovery with CI and keeps DOM separate from parallel tests", () => {
	for (const profile of ["platform", "full"]) {
		const workers = profile === "full" ? 2 : 1;
		const ci = plan(
			"scripts/ci/run-ci-tests.ts",
			"--plan",
			"--profile=" + profile,
			"--parallel=" + workers,
			"--isolate",
			"--timeout=10000",
			"--max-concurrency=" + workers,
		);
		const quality = plan("run", "quality:plan:" + profile);
		assert.deepEqual(quality, ci);
		const files = quality.flatMap((pass) => pass.files);
		for (const file of ["tests/cli/cli-quality.test.ts", "tests/unit/quality-reports.test.ts"])
			assert.ok(files.includes(file));
		assert.equal(files.length, new Set(files).size);
		for (const pass of quality) assert.ok(pass.args.includes("--isolate"));
		if (profile === "platform") {
			assert.equal(quality.length, 1);
			continue;
		}
		const [engine, core, dom] = quality;
		assert.deepEqual(
			engine.files.map((file) => file.slice(2)),
			[
				...paths("engines/groma/tests/**/*.test.{ts,tsx}"),
				"engines/groma/plugins/tests/scanner-upgrades.test.ts",
			].sort(),
		);
		assert.deepEqual([...core.files, ...dom.files].sort(), paths("tests/**/*.test.{ts,tsx}"));
		assert.ok(dom.files.includes("tests/web/react-dom-preload.test.ts"));
		assert.equal(dom.env.DEVKIT_TEST_SKIP_DOM_PRELOAD, null);
		assert.equal(core.env.DEVKIT_TEST_SKIP_DOM_PRELOAD, "1");
		assert.equal(engine.env.DEVKIT_TEST_SKIP_DOM_PRELOAD, "1");
		assert.ok(core.args.includes("--parallel=2"));
		for (const pass of [dom, engine]) assert.ok(!pass.args.some((arg) => arg.startsWith("--parallel")));
	}
});
