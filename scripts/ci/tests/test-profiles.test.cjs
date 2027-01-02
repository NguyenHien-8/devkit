const { it } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, resolve } = require("node:path");

const cwd = resolve(__dirname, "../../..");
const runner = resolve(cwd, "scripts/ci/run-ci-tests.ts");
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
			`--profile=${profile}`,
			`--parallel=${workers}`,
			"--isolate",
			"--timeout=10000",
			`--max-concurrency=${workers}`,
		);
		const quality = plan("run", `quality:plan:${profile}`);
		assert.deepEqual(quality, ci);
		assert.deepEqual(plan("run", profile === "platform" ? "test:platform" : "test", "--plan"), ci);
		const files = quality.flatMap((pass) => pass.files);
		for (const file of [
			"tests/cli/cli-quality.test.ts",
			"tests/unit/quality-reports.test.ts",
			"tests/integration/quality-providers.test.ts",
			"tests/integration/quality-native.test.ts",
			"tests/integration/quality-dashboard.test.ts",
			"tests/unit/quality-toolchains.test.ts",
			"tests/integration/coverage-history.test.ts",
		])
			assert.ok(files.includes(file));
		assert.equal(files.length, new Set(files).size);
		for (const pass of quality) assert.ok(pass.args.includes("--isolate"));
		if (profile === "platform") {
			assert.equal(quality.length, 1);
			for (const file of files) {
				assert.match(file, /^tests\//);
				assert.doesNotMatch(readFileSync(resolve(cwd, file), "utf8"), /["']jsdom["']/);
			}
			continue;
		}
		const [engine, core, dom] = quality;
		assert.deepEqual(
			engine.files.map((file) => file.slice(2)),
			[
				...paths("engines/groma/tests/**/*{.test,.spec,_test,_spec}.{ts,tsx,js,jsx,cts,cjs,mts,mjs}"),
				"engines/groma/plugins/tests/scanner-upgrades.test.ts",
			].sort(),
		);
		assert.deepEqual(
			[...core.files, ...dom.files].sort(),
			paths("tests/**/*{.test,.spec,_test,_spec}.{ts,tsx,js,jsx,cts,cjs,mts,mjs}"),
		);
		assert.ok(dom.files.includes("tests/web/react-dom-preload.test.ts"));
		assert.equal(dom.env.DEVKIT_TEST_SKIP_DOM_PRELOAD, null);
		assert.equal(core.env.DEVKIT_TEST_SKIP_DOM_PRELOAD, "1");
		assert.equal(engine.env.DEVKIT_TEST_SKIP_DOM_PRELOAD, "1");
		assert.ok(core.args.includes("--parallel=2"));
		for (const pass of [dom, engine]) assert.ok(!pass.args.some((arg) => arg.startsWith("--parallel")));
	}
});

it("accounts for every repository suite once across full, scanner qualification and Node tooling", () => {
	// Independent of Bun's roots and Node's glob. A new suffix or misplaced suite needs an owner.
	const inventory = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
		cwd,
		encoding: "utf8",
	})
		.split("\0")
		.filter((file) => /(?:^|[._/-])(?:test|spec)\.[cm]?[tj]sx?$/.test(file))
		.sort();
	const full = plan("run", "test", "--plan").flatMap(({ files }) => files.map((file) => file.replace(/^\.\//, "")));
	const scanner = plan(
		"-e",
		`
		import { scannerTestPlan } from "./scripts/architecture/scanner-tests.ts";
		import pin from "./scripts/architecture/upstream.json";
		console.log(JSON.stringify(scannerTestPlan(pin.scanners, "linux-x64", true)));
	`,
	).flatMap(({ files }) => files);
	const command = require("../../../package.json").scripts["test:tooling"];
	const match = /^node --test "([^"]+)"$/.exec(command);
	assert.ok(match, "Expected native Node discovery");
	const tooling = paths(match[1]);
	assert.ok(tooling.length > 0);
	assert.deepEqual([...full, ...scanner, ...tooling].sort(), inventory);
});

it("executes nested suites exactly once and preserves later reports after a failing pass", (t) => {
	const root = mkdtempSync(resolve(tmpdir(), "devkit-profile-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const write = (file, text) => {
		mkdirSync(dirname(resolve(root, file)), { recursive: true });
		writeFileSync(resolve(root, file), text);
	};
	const suite = (name, skipDom, fail = false) => `import {test,expect} from 'bun:test';
		test('${name}', () => {
			expect(process.env.DEVKIT_TEST_SKIP_DOM_PRELOAD).toBe(${skipDom ? '"1"' : "undefined"});
			expect(${fail}).toBe(false);
		});`;
	write("bunfig.toml", '[test]\nroot="./tests"\n');
	write("engines/groma/plugins/tests/scanner-upgrades.test.ts", suite("upgrade", true));
	write("engines/groma/tests/nested/problem.spec.mts", suite("regression", true, true));
	write("tests/unit/nested/sample_test.js", suite("core", true));
	write("tests/web/dom.test.tsx", `// import "jsdom"\n${suite("dom", false)}`);
	const run = (...args) =>
		spawnSync("bun", [runner, "--profile=full", "--parallel=2", "--isolate", ...args], {
			cwd: root,
			encoding: "utf8",
			env: { ...process.env, DEVKIT_TEST_SKIP_DOM_PRELOAD: "1" },
		});
	const result = run("--reporter=junit", "--reporter-outfile=tests.xml");
	assert.equal(result.status, 1, result.stderr);
	for (const [file, names] of [
		["tests-architecture.xml", ["regression", "upgrade"]],
		["tests.xml", ["core"]],
		["tests-dom.xml", ["dom"]],
	]) {
		const xml = readFileSync(resolve(root, file), "utf8");
		assert.deepEqual([...xml.matchAll(/<testcase name="([^"]+)"/g)].map((match) => match[1]).sort(), names);
		assert.equal(xml.includes("<failure"), file === "tests-architecture.xml");
	}
	for (const option of ["--only", "--no-isolate", "tests/unit/nested/sample_test.js"]) {
		assert.notEqual(run("--plan", option).status, 0);
	}
	rmSync(resolve(root, "engines/groma/plugins/tests/scanner-upgrades.test.ts"));
	assert.notEqual(run("--plan").status, 0);
});

it("keeps native scanner reports separate and preserves failures without rerunning suites", (t) => {
	const base = mkdtempSync(resolve(tmpdir(), "devkit-scanners-"));
	t.after(() => rmSync(base, { recursive: true, force: true }));
	const root = resolve(base, "project");
	const plugins = resolve(root, "engines/groma/plugins");
	mkdirSync(resolve(plugins, "tests"), { recursive: true });
	const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
	git("init", "-q");
	writeFileSync(resolve(plugins, "scanner.ts"), "export const scan = () => true;");
	writeFileSync(
		resolve(plugins, "tests/go-scanner.test.ts"),
		`
		import {expect,test} from "bun:test";
		import {scan} from "../scanner.ts";
		test("source", () => expect(scan()).toBe(!process.env.TEST_FAILURE));
	`,
	);
	git("-c", "core.autocrlf=false", "add", ".");
	git(
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.org",
		"-c",
		"commit.gpgsign=false",
		"commit",
		"-qm",
		"scanner",
	);
	const script = resolve(cwd, "scripts/architecture/scanner-tests.ts").replaceAll("\\", "/");
	for (const fail of [false, true]) {
		const out = resolve(base, fail ? "failure" : "success");
		const program = `
			import {execFileSync} from "node:child_process";
			import {runScannerTests} from ${JSON.stringify(script)};
			const files = ["engines/groma/plugins/tests/go-scanner.test.ts"];
			await runScannerTests([{files, args:["--parallel=2"]}, {files,args:["-t","^other"]}], (...args) => {
				console.log(JSON.stringify(args));
				if (!args.includes("-t")) execFileSync(process.execPath, args, {cwd:"engines/groma/plugins", stdio:"inherit"});
			}, ${JSON.stringify(out)});
		`;
		const result = spawnSync("bun", ["-e", program], {
			cwd: root,
			encoding: "utf8",
			env: { ...process.env, TEST_FAILURE: fail ? "1" : "" },
		});
		assert.equal(result.status, fail ? 1 : 0, result.stderr);
		const commands = result.stdout
			.split(/\r?\n/)
			.filter((line) => line.startsWith("["))
			.map((line) => JSON.parse(line));
		assert.equal(commands.length, fail ? 1 : 2);
		if (!fail) assert.deepEqual(commands[1], ["test", "-t", "^other", "./tests/go-scanner.test.ts"]);
		const manifest = JSON.parse(readFileSync(resolve(out, "manifest.json"), "utf8"));
		assert.equal(manifest.revision.head, git("rev-parse", "HEAD"));
		assert.equal(manifest.verified, false);
		assert.equal(manifest.completed, !fail);
		assert.match(readFileSync(resolve(out, "lcov.info"), "utf8"), /SF:scanner\.ts/);
		assert.equal(readFileSync(resolve(out, "junit.xml"), "utf8").includes("<failure"), fail);
	}
});
