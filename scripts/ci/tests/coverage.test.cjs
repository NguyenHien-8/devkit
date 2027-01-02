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
	mkdirSync(join(cwd, "vendor"));
	write("vendor/only.ts", "export const x = 1;\n");
	write("math.test.ts", 'import {test} from "bun:test"; import "./vendor/only";test("none",()=>{});');
	const noSources = run("noSources");
	assert.notEqual(noSources.result.status, 0);
	assert.equal(existsSync(join(noSources.path, "lcov.info")), false);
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

// One isolated campaign exercises discovery, native production and passive
// validation without depending on a hosted service or rerunning real suites.
test("rebuilds a revision-bound campaign and rejects tampered reports and stale selections", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "devkit-campaign-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const cwd = join(dir, "project");
	mkdirSync(cwd);
	const env = { ...process.env, GITHUB_REPOSITORY: "fixture/test", GITHUB_RUN_ID: "10", GITHUB_RUN_ATTEMPT: "1" };
	delete env.NODE_TEST_CONTEXT;
	env.GITHUB_STEP_SUMMARY = join(dir, "summary.md");
	const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, env, encoding: "utf8", stdio: "pipe" });
	const git = (...args) => run("git", ...args).trim();
	const commit = () => {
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
			"fixture",
		);
		return git("rev-parse", "HEAD");
	};
	const write = (file, text) => {
		mkdirSync(resolve(cwd, file, ".."), { recursive: true });
		writeFileSync(resolve(cwd, file), text);
	};
	git("init", "-q");
	write(".gitignore", "test-results*.xml\n");
	const plugins = "engines/groma/plugins";
	// Keep production sources outside the fixture's tests directories.
	for (const [name, file] of Object.entries({
		arch: "engines/groma/tests/arch",
		upgrade: plugins + "/tests/scanner-upgrades",
		core: "tests/math",
		dom: "tests/web/react-dom-preload",
		scanner: plugins + "/tests/r-scanner",
	})) {
		const target =
			name === "scanner"
				? plugins + "/scanners/r/code.ts"
				: name === "arch"
					? "engines/groma/src/model.ts"
					: "src/" + name + ".ts";
		const from = require("node:path")
			.relative(resolve(cwd, file, ".."), resolve(cwd, target))
			.replaceAll("\\", "/");
		write(
			file + ".test.ts",
			'import {test,expect} from "bun:test";import {v} from "' + from + '";test("value",()=>expect(v).toBe(1));',
		);
		write(target, "export const v=1;\n");
	}
	write("scripts/ci/tooling-reporter.mjs", readFileSync(resolve(__dirname, "../tooling-reporter.mjs")));
	write("scripts/util.cjs", "module.exports=1;\n");
	write(
		"scripts/tests/native.test.cjs",
		'require("node:test").test("value",()=>require("node:assert/strict").equal(require("../util.cjs"),1));',
	);
	env.SCANNER_BASE = commit();
	write(plugins + "/scanners/r/code.ts", "export const v=1; // update\n");
	env.GITHUB_SHA = commit();
	env.DEVKIT_COVERAGE_BASE = env.SCANNER_BASE;
	delete env.DEVKIT_PR_HEAD;
	const script = (name) => resolve(__dirname, "..", name + ".ts").replaceAll("\\", "/");
	run(
		"bun",
		script("run-ci-tests"),
		"--profile=full",
		"--parallel=2",
		"--isolate",
		"--timeout=10000",
		"--max-concurrency=2",
		"--reporter=junit",
		"--reporter-outfile=test-results.xml",
		"--coverage-dir=" + join(dir, "full"),
	);
	run("bun", script("tooling-coverage"), join(dir, "tooling"));
	run(
		"bun",
		"-e",
		`import {runScannerTests,scannerTestPlan} from ${JSON.stringify(script("../architecture/scanner-tests"))};
 import {execFileSync} from "node:child_process";
 await runScannerTests(scannerTestPlan(["r"],"linux-x64",true),(...args)=>execFileSync(process.execPath,args,{cwd:"engines/groma/plugins",stdio:"inherit"}),${JSON.stringify(join(dir, "scanners"))},["r"]);`,
	);
	const verify = (id) => run("bun", script("validate-coverage"), dir, join(dir, id));
	verify("out");
	const report = JSON.parse(readFileSync(join(dir, "out", "summary.json")));
	assert.equal(report.status, "complete");
	assert.equal(report.profile, "full");
	const reportFile = (name) => join(dir, "out", name);
	const native = JSON.parse(readFileSync(reportFile("report.json")));
	assert.equal(native.verdict, "passed");
	assert.equal(native.verified, true);
	assert.equal(native.metrics[0].hit, report.totals.covered);
	assert.equal(native.metrics[0].patch.base, env.SCANNER_BASE);
	assert.equal(native.conditions.find((c) => c.kind === "losses").state, "unavailable");
	assert.equal(native.conditions.find((c) => c.kind === "losses").severity, "info");
	for (const name of ["report.html", "report.md"]) {
		const body = readFileSync(reportFile(name), "utf8");
		assert.ok(body.includes(native.id));
		assert.ok(body.includes("changed-lines"));
		assert.ok(!body.includes(cwd));
	}
	assert.equal(report.campaign.revision, env.GITHUB_SHA);
	// Exercise the publishing job's handoff on real validated output without contacting Codecov.
	const yaml = require("node:module").createRequire(require.resolve("gray-matter"))("js-yaml");
	const workflow = yaml.load(readFileSync(resolve(__dirname, "../../../.github/workflows/ci.yml"), "utf8"));
	const guard = workflow.jobs.codecov.steps.find((s) => s.id === "verify");
	const program = /^node <<'NODE'\n([\s\S]+)\nNODE\n?$/.exec(guard.run)[1];
	const handoff = (overrides = {}) =>
		execFileSync(process.execPath, ["-e", program], {
			cwd: join(dir, "out"),
			env: { ...env, ...overrides },
			stdio: "pipe",
		});
	handoff();
	assert.throws(() => handoff({ GITHUB_SHA: "0".repeat(40) }));
	assert.throws(() => handoff({ GITHUB_REPOSITORY: "another/repository" }));
	assert.throws(() => handoff({ GITHUB_RUN_ID: "11" }));
	for (const name of ["report.md", "report.json", "report.html", "units.json", "handoff.json"]) {
		const path = reportFile(name);
		const original = readFileSync(path);
		writeFileSync(path, name === "handoff.json" ? "{}" : Buffer.concat([original, Buffer.from(" ")]));
		assert.throws(() => handoff());
		writeFileSync(path, original);
	}
	const modulePath = JSON.stringify(script("coverage-reports"));
	const read = () =>
		run(
			"bun",
			"-e",
			`import {readBaseline} from ${modulePath};await readBaseline(process.argv[1],process.env.GITHUB_REPOSITORY,process.env.GITHUB_SHA,"10-1")`,
			join(dir, "out"),
		);
	read();
	const merge = git(
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.org",
		"-c",
		"commit.gpgsign=false",
		"commit-tree",
		"HEAD^{tree}",
		"-p",
		env.SCANNER_BASE,
		"-p",
		env.GITHUB_SHA,
		"-m",
		"synthetic",
	);
	// Replay validated observations, remove one mandatory scope and check PR parent binding.
	run(
		"bun",
		"-e",
		`import {readBaseline,publishNative} from ${modulePath};
	const [input,out,merge]=process.argv.slice(1);
	const prior=await readBaseline(input,process.env.GITHUB_REPOSITORY,process.env.GITHUB_SHA,"10-1");
	const r=prior.report;
	const replay=()=>publishNative(process.cwd(),input,out,r.context,r,{plan:r.plan},prior.excluded,[],r.scannerSelection,r.ids,{});
	await replay();
	const original=r.provenance;
	r.provenance=original.filter(p=>p.scope!=="dom");
	await replay();
	r.context.revision=r.campaign.revision=merge;
	r.provenance=original.map(p=>({...p,revision:merge}));
	process.env.DEVKIT_PR_HEAD=process.env.GITHUB_SHA;
	const pr=(suffix)=>publishNative(process.cwd(),input,out+suffix,r.context,r,{plan:r.plan},prior.excluded,[],r.scannerSelection,r.ids,{});
	await pr("-merge");
	process.env.DEVKIT_PR_HEAD=process.env.DEVKIT_COVERAGE_BASE;
	await pr("-wrong");`,
		join(dir, "out"),
		join(dir, "replay"),
		merge,
	);
	const merged = JSON.parse(readFileSync(join(dir, "replay-merge", "report.json")));
	assert.equal(merged.baseRevision, env.SCANNER_BASE);
	assert.equal(merged.revision, merge);
	const wrong = JSON.parse(readFileSync(join(dir, "replay-wrong", "report.json")));
	assert.equal(wrong.baseRevision, undefined);
	assert.ok(wrong.limitations.includes("history-unavailable"));
	const replay = JSON.parse(readFileSync(join(dir, "replay", "report.json")));
	assert.deepEqual(replay.conditions, native.conditions);
	assert.equal(replay.id, native.id);
	const blocked = JSON.parse(readFileSync(join(dir, "replay-diagnostic", "report.json")));
	assert.equal(blocked.verdict, "blocked");
	assert.ok(blocked.conditions.some((c) => c.severity === "blocking" && c.state === "failed"));
	assert.match(readFileSync(join(dir, "replay-diagnostic", "report.md"), "utf8"), /blocked/);
	assert.throws(() =>
		execFileSync(process.execPath, ["-e", program], { cwd: join(dir, "replay-diagnostic"), env, stdio: "pipe" }),
	);
	assert.throws(() => readWithWrongRun());
	function readWithWrongRun() {
		return run(
			"bun",
			"-e",
			`import {readBaseline} from ${modulePath};await readBaseline(process.argv[1],process.env.GITHUB_REPOSITORY,process.env.GITHUB_SHA,"10-2")`,
			join(dir, "out"),
		);
	}
	const verifiedSummary = join(dir, "out", "summary.json");
	const originalSummary = readFileSync(verifiedSummary);
	for (const change of [{ status: "partial" }, { lineExport: "incomplete" }]) {
		writeFileSync(verifiedSummary, JSON.stringify({ ...report, ...change }));
		assert.throws(() => handoff());
	}
	writeFileSync(verifiedSummary, originalSummary);
	const verified = join(dir, "out", "lcov.info");
	const bytes = readFileSync(verified);
	writeFileSync(verified, Buffer.concat([bytes, Buffer.from(" ")]));
	assert.throws(() => handoff());
	writeFileSync(verified, bytes);
	assert.equal(report.campaign.owner, env.GITHUB_REPOSITORY);
	assert.equal(report.campaign.campaign, "10-1");
	assert.deepEqual(
		report.provenance.map((p) => p.scope),
		["architecture", "core", "dom", "tooling", "scanners"],
	);
	assert.deepEqual(report.incompatible, []);
	assert.deepEqual(report.missing, []);
	assert.equal(
		require("node:crypto")
			.createHash("sha256")
			.update(readFileSync(join(dir, "out", "lcov.info")))
			.digest("hex"),
		report.lcov,
	);
	assert.equal(JSON.parse(readFileSync(join(dir, "out", "units.json"))).length, report.measured);
	assert.equal(report.modelVersion, 1);
	assert.equal(report.completeness.artifacts, true);
	assert.equal(report.metrics.repository.lines.found, report.totals.lines);
	assert.equal(report.identity.length, report.eligible + report.totals.unsupported);
	for (const p of report.provenance) {
		assert.equal(p.format, "lcov");
		assert.equal(p.modelVersion, 1);
		assert.equal(p.reportVersion, "tracefile");
	}
	const summaryText = readFileSync(env.GITHUB_STEP_SUMMARY, "utf8");
	assert.ok(summaryText.includes(report.totals.covered + "/" + report.totals.lines + " reported lines"));
	assert.ok(summaryText.includes("coverage-verified-" + env.GITHUB_SHA));
	for (const [module, totals] of Object.entries(report.modules))
		assert.ok(summaryText.includes("| " + module + " | " + totals.covered + "/" + totals.lines + " |"));
	assert.equal(report.scannerSelection, "affected");
	for (const name of ["core", "architecture", "scanners", "tooling"])
		assert.ok(report.modules[name].measured > 0, name);
	for (const [index, file] of [
		"full/core/lcov.info",
		"scanners/junit.xml",
		"tooling/suites.jsonl",
		"full/summary.json",
	].entries()) {
		const path = join(dir, file);
		const original = readFileSync(path, "utf8");
		if (index === 3) {
			const summary = JSON.parse(original);
			summary.totals.lines++;
			writeFileSync(path, JSON.stringify(summary));
		} else writeFileSync(path, original + " ");
		assert.throws(() => verify("bad" + index));
		writeFileSync(path, original);
	}
	for (const [key, name, change] of [
		["child", "scanners/execution.json", (s) => s.completedPasses.pop()],
		["owner", "tooling/manifest.json", (s) => (s.before.repository = "other/repo")],
		["package", "scanners/manifest.json", (s) => (s.packageRoot = ".")],
		["execution", "full/summary.json", (s) => (s.passes[0].exitCode = 1)],
		["hidden", "full/summary.json", (s) => (s.revision.hidden = 1)],
		["scope", "full/summary.json", (s) => s.passes.pop()],
	]) {
		const file = join(dir, name);
		const original = readFileSync(file, "utf8");
		const data = JSON.parse(original);
		change(data);
		writeFileSync(file, JSON.stringify(data));
		assert.throws(() => verify(key));
		assert.equal(existsSync(join(dir, key)), false);
		writeFileSync(file, original);
	}
	assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, "utf8"), /Invalid native coverage/);
	const toolPath = join(dir, "tooling/lcov.info");
	const metadata = join(dir, "tooling/manifest.json");
	const saved = readFileSync(toolPath, "utf8");
	const savedMeta = readFileSync(metadata, "utf8");
	const traversal = "SF:tmp/../scripts/util.cjs\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
	writeFileSync(toolPath, traversal);
	writeFileSync(
		metadata,
		JSON.stringify({
			...JSON.parse(savedMeta),
			digest: require("node:crypto").createHash("sha256").update(traversal).digest("hex"),
		}),
	);
	assert.throws(() => verify("traversal"), /traversal/);
	writeFileSync(toolPath, saved);
	writeFileSync(metadata, savedMeta);
	// A matching digest cannot turn anonymous counters into native line evidence.
	const counters = "SF:scripts/util.cjs\nLF:1\nLH:1\nend_of_record\n";
	const meta = join(dir, "tooling/manifest.json");
	const originalMeta = readFileSync(meta, "utf8");
	const raw = join(dir, "tooling/lcov.info");
	const originalRaw = readFileSync(raw);
	writeFileSync(raw, counters);
	writeFileSync(
		meta,
		JSON.stringify({
			...JSON.parse(originalMeta),
			digest: require("node:crypto").createHash("sha256").update(counters).digest("hex"),
		}),
	);
	assert.throws(() => verify("anonymous"), /executable line identities/);
	assert.equal(existsSync(join(dir, "anonymous")), false);
	writeFileSync(raw, originalRaw);
	writeFileSync(meta, originalMeta);
	env.GITHUB_RUN_ATTEMPT = "2";
	assert.throws(() => verify("stale"));
});
