const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { test } = require("node:test");

test("profile export binds actual Bun output to HEAD and withholds failed or stale aggregates", (t) => {
	const base = mkdtempSync(join(tmpdir(), "devkit-profile-"));
	t.after(() => rmSync(base, { recursive: true, force: true }));
	const cwd = join(base, "project");
	mkdirSync(cwd);
	const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
	git("init", "-q");
	const write = (name, text) => writeFileSync(join(cwd, name), text);
	write("math.ts", "export const sum = (n:number) => n + 1;\n");
	write("missing.ts", "export const notImported = false;\n");
	write("removed.ts", "export const removed = false;\n");
	const suite =
		'import {test,expect} from "bun:test";import {sum} from "./math";test("adds",()=>expect(sum(1)).toBe(2));';
	write("math.test.ts", suite);
	git("add", ".");
	git(
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.org",
		"-c",
		"commit.gpgsign=false",
		"commit",
		"-qm",
		"test",
	);
	rmSync(join(cwd, "removed.ts"));
	const runner = resolve(__dirname, "../profile-coverage.ts");
	function run(name) {
		const path = join(base, name);
		const program =
			"import {runCoveredTests} from " +
			JSON.stringify(runner.replaceAll("\\", "/")) +
			';process.exit(await runCoveredTests("sample",[{name:"one",files:["math.test.ts"],args:["--isolate"],env:{DEVKIT_TEST_SKIP_DOM_PRELOAD:"1"}}],' +
			JSON.stringify(path) +
			"));";
		const result = spawnSync("bun", ["-e", program], { cwd, encoding: "utf8" });
		assert.ok(existsSync(join(path, "one", "junit.xml")), result.stderr);
		assert.ok(existsSync(join(path, "one", "lcov.info")), result.stderr);
		return { path, result };
	}
	const { path, result } = run("valid");
	assert.equal(result.status, 0, result.stderr);
	const manifest = JSON.parse(readFileSync(join(path, "summary.json"), "utf8"));
	assert.equal(manifest.revision.head, git("rev-parse", "HEAD"));
	assert.equal(manifest.totals.unmeasured, 1);
	assert.equal(manifest.totals.measured, 1);
	assert.deepEqual(
		manifest.sources.map((source) => source.path),
		["math.ts", "missing.ts"],
	);
	assert.match(readFileSync(join(path, "lcov.info"), "utf8"), /SF:math.ts\nDA:1,1\nLF:1\nLH:1/);
	writeFileSync(join(base, "external.ts"), "export const fixture = 1;");
	write("math.test.ts", `import "../external.ts";${suite}`);
	const external = run("external");
	assert.equal(external.result.status, 0, external.result.stderr);
	const summary = JSON.parse(readFileSync(join(external.path, "summary.json"), "utf8"));
	assert.equal(summary.passes[0].excluded.length, 1);
	assert.equal(summary.lcov, manifest.lcov);
	write("math.test.ts", suite.replace("toBe(2)", "toBe(3)"));
	const failure = run("failure");
	assert.notEqual(failure.result.status, 0);
	assert.match(failure.result.stderr, /adds/);
	assert.equal(existsSync(join(failure.path, "lcov.info")), false);
	write("math.test.ts", `${suite}await Bun.write("missing.ts","changed");`);
	const stale = run("stale");
	assert.notEqual(stale.result.status, 0);
	assert.equal(existsSync(join(stale.path, "lcov.info")), false);
});
