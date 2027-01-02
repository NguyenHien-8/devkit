import { dlopen } from "bun:ffi";
import { afterEach, beforeEach, expect, it, spyOn } from "bun:test";
import { mkdir, readFile, realpath, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/devkit.ts";
import { dimensions, metricFiles, summary } from "../../src/features/code-quality/domain/analytics.ts";
import { test as bunTest } from "../../src/features/code-quality/providers/javascript.ts";
import { sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { collectResult } from "../../src/features/code-quality/services/collect.ts";
import { execute, waitForGroupExit } from "../../src/features/code-quality/services/execute.ts";
import { fingerprint } from "../../src/features/code-quality/services/fingerprint.ts";
import { projectContext } from "../../src/features/code-quality/services/project.ts";
import { runQuality } from "../../src/features/code-quality/services/run.ts";
import { revision } from "../../src/features/code-quality/services/scope.ts";
import { windowsJob } from "../../src/features/code-quality/services/windows-job.ts";
import { createExternal } from "../../src/features/workspaces/services/external.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createTestDirOutsideRepository, safeCleanup } from "../support/test-utils.ts";

let base: string;
let root: string;
const testFile = "math.test.ts";
const cli = (...args: string[]) => $`bun ${getTestCliPath()} ${args}`.cwd(root).quiet().nothrow();
const run = (...args: string[]) => cli("quality", "test", "--allow-execution", "--json", ...args);
beforeEach(async () => {
	base = await realpath(await createTestDirOutsideRepository("quality"));
	root = join(base, "source");
	await mkdir(root);
	await Bun.write(
		join(root, "devkit/config.yml"),
		"project_name: Sample\ndevkit_data_version: " + DEVKIT_DATA_VERSION + "\n",
	);
	await Bun.write(join(root, "math.ts"), "export const add=(n:number)=>n+1;\n");
	await Bun.write(
		join(root, testFile),
		'import {expect,test} from "bun:test"; import {add} from "./math"; test("sum",()=>expect(add(1)).toBe(2));',
	);
});
afterEach(async () => safeCleanup(base));

it("imports the seven offline producer formats through one Git-bound CLI campaign", async () => {
	const load = (name: string) => Bun.file(join(import.meta.dir, "../fixtures/native-reports", name + ".txt")).text();
	const inputs = [
		["bun", "lcov.info", "lcov", "sample.js", "javascript"],
		["js", "istanbul.json", "istanbul", "sample.js", "javascript"],
		["xml", "coverage.xml", "cobertura", "sample.py", "python"],
		["py", "coverage.json", "coverage.py", "sample.py", "python"],
		["java", "jacoco.xml", "jacoco", "Sample.java", "java"],
		["go", "go.out", "go", "demo/sample.go", "go"],
		["rust", "llvm.json", "llvm", "sample.rs", "rust"],
	] as const;
	await Bun.write(join(root, ".gitignore"), "coverage/\n");
	for (const [pkg, , , file] of inputs) await Bun.write(join(root, pkg, file), await load(file.replace("demo/", "")));
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c user.name=Test -c user.email=test@example.org -c commit.gpgsign=false commit -qm fixture`
		.cwd(root)
		.quiet();
	const inspect = (...args: string[]) => cli("quality", "coverage", ...args);
	const identity = (await inspect("--json")).json();
	const campaign = { ...identity, campaign: "offline" };
	const reports = await Promise.all(
		inputs.map(async ([pkg, report, format, path, lang]) => {
			const file = "coverage/" + pkg + ".data";
			await Bun.write(join(root, file), await load(report));
			const sourceRoot = pkg === "rust" ? "/src/src" : undefined;
			const native = sourceRoot ? "\\src\\src\\sample.rs" : path;
			return {
				file,
				sourceRoot,
				origin: {
					...campaign,
					scope: pkg,
					provider: pkg,
					version: "1",
					format,
					platform: "offline",
					packageRoot: pkg,
					digest: sha256(await Bun.file(join(root, file)).text()),
				},
				languages: [lang],
				sources: { [native]: { path, sha256: sha256(await Bun.file(join(root, pkg, path)).text()) } },
			};
		}),
	);
	const manifest = "coverage/import.json";
	const save = async (automatic: boolean) =>
		Bun.write(
			join(root, manifest),
			JSON.stringify({
				...campaign,
				expected: reports.map((r) => r.origin.scope),
				reports: reports.map((r) => ({ ...r, origin: { ...r.origin, format: automatic ? "auto" : r.origin.format } })),
			}),
		);
	const args = ["--manifest", manifest];
	await save(false);
	const explicit = await inspect(...args, "--json", "--details");
	expect(explicit.exitCode).toBe(0);
	expect(explicit.json()).toMatchObject({
		status: "complete",
		nativeFiles: 7,
		measured: 5,
		modelVersion: 1,
		reusable: false,
		lineExport: "incomplete",
	});
	expect(explicit.json().provenance.map((o: { format: string }) => o.format)).toEqual(inputs.map((i) => i[2]));
	await save(true);
	expect((await inspect(...args, "--json", "--details")).text()).toBe(explicit.text());
	const isolated = { ...process.env, HOME: base, USERPROFILE: base };
	const saved = await inspect(...args, "--persist", "--json").env(isolated);
	if (saved.exitCode) throw Error(saved.stderr.toString());
	const stored = await inspect("--history", "inspect", "--snapshot", saved.json().snapshot, "--json").env(isolated);
	expect(stored.json().manifest).toMatchObject({ trust: "imported", reusable: false });
	expect(stored.json().payload.report.totals).toEqual(explicit.json().totals);
	expect(stored.json().payload.report.units).toHaveLength(explicit.json().units.length);
	const observation = { ...stored.json().payload, id: saved.json().snapshot, trust: "imported", dirty: false };
	for (const metric of dimensions) {
		const { hit, found } = explicit.json().metrics.repository[metric];
		expect(summary(metricFiles(observation, metric))).toMatchObject({ hit, found });
	}
	{
		const metric = "lines";
		const analysis = await inspect(
			"--history",
			"analyze",
			"--snapshot",
			saved.json().snapshot,
			"--metric",
			metric,
			"--group-by",
			"package",
			"--json",
		).env(isolated);
		if (analysis.exitCode) throw Error(analysis.stderr.toString());
		const { hit, found } = explicit.json().metrics.repository[metric];
		expect(analysis.json()).toMatchObject({ schemaVersion: 1, metric, summary: { hit, found } });
	}
	expect(stored.text()).not.toContain("/src/src");
	const exportResult = await inspect(...args, "--lcov");
	expect(exportResult.exitCode).not.toBe(0);
	expect(exportResult.text()).toBe("");
});
it("persists native coverage across CLI sessions and previews cleanup before applying", async () => {
	await Bun.write(join(root, "tests/support/preload.ts"), "export const preload = true;");
	await Bun.write(join(root, "bunfig.toml"), '[test]\npreload = ["./tests/support/preload.ts"]\n');
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c user.name=Test -c user.email=test@example.org -c commit.gpgsign=false commit -qm fixture`
		.cwd(root)
		.quiet();
	const call = async (...args: string[]) => {
		const result = await cli("quality", ...args, "--json").env({ ...process.env, HOME: base, USERPROFILE: base });
		if (result.exitCode) throw Error(result.stderr.toString());
		return result.json();
	};
	const { snapshot, coverage } = await call("test", "--coverage", "--allow-execution", "--file", testFile, "--persist");
	expect(snapshot).toMatch(/^coverage:v1:[a-f0-9]{64}$/);
	const history = (...args: string[]) => call("coverage", "--history", ...args);
	expect((await history("inspect", "--snapshot", snapshot)).manifest.reusable).toBe(false);
	expect((await history("export", "--snapshot", snapshot, "--scope", "test")).text).toBe(coverage.lcov);
	expect(coverage.lcov).toContain("preload.ts");
	expect(await history("trend", "--snapshot", snapshot)).toMatchObject({ reason: "insufficient-history", trend: [] });
	expect(await history("gaps", "--snapshot", snapshot, "--ownership")).toMatchObject({
		context: "unavailable",
		summary: { hit: 1, found: 1 },
	});
	expect(await history("cleanup", "--max-count", "0")).toMatchObject({ remove: [snapshot], applied: false });
	expect((await history("list")).total).toBe(1);
	expect((await history("cleanup", "--max-count", "0", "--apply")).applied).toBe(true);
	expect((await history("verify")).snapshots).toBe(0);
});
it("inspects and plans passively, then co-produces test and coverage evidence in one execution", async () => {
	const marker = join(root, "executed");
	await Bun.write(
		join(root, testFile),
		'import {test} from "bun:test"; import {add} from "./math"; test("once",async()=>{await Bun.write("executed",String(add(1)))})',
	);
	const info = await cli("quality", "inspect", "--json");
	expect(info.json().providers.map((p: { id: string }) => p.id)).toEqual(["biome", "test", "types"]);
	const plan = await cli("quality", "plan", "test", "coverage", "--file", testFile, "--json");
	expect(plan.json()).toMatchObject({ capabilities: ["test", "coverage"], provider: "test", requiresExecution: true });
	expect(plan.json().reportArgs).toContain("--coverage-reporter=lcov");
	expect((await cli("quality", "run", "test", "coverage", "--file", testFile)).exitCode).not.toBe(0);
	expect(await Bun.file(marker).exists()).toBeFalse();
	const result = await cli("quality", "run", "test", "coverage", "--file", testFile, "--allow-execution", "--json");
	expect(result.json()).toMatchObject({ status: "passed", summary: { passed: 1 } });
	expect(result.json().execution.passes).toHaveLength(1);
	expect(await Bun.file(marker).text()).toBe("2");
});

it("rejects fabricated JUnit files and oversized reports without dropping native output", async () => {
	const xml =
		'<testsuites tests="1" failures="0" skipped="0"><testsuite file="absent.test.ts" tests="1" failures="0" skipped="0"><testcase file="absent.test.ts" name="one"/></testsuite></testsuites>';
	await Bun.write(join(base, "junit.xml"), xml);
	for (const remaining of [4096, 10]) {
		const { result } = await collectResult(
			bunTest,
			{ stdout: "saved", stderr: "1 pass\\n0 fail\\nRan 1 test across 1 file. [1s]", exitCode: 0 },
			root,
			[],
			base,
			false,
			{ remaining },
		);
		expect(result).toMatchObject({ status: "invalid-report", raw: { stdout: "saved" } });
		if (remaining === 10) expect(result.raw.limitExceeded).toBeTrue();
		else expect(result.raw.junit).toBe(xml);
	}
});

it("reports missing project tools", async () => {
	const missing = await cli("quality", "biome", "--allow-execution", "--json");
	expect(missing.exitCode).toBe(1);
	expect(missing.json()).toMatchObject({ status: "unavailable", revision: null, raw: null });
});

it("does not run a suite with an incompatible Bun version or malformed configuration", async () => {
	const manifest = join(root, "package.json");
	await Bun.write(manifest, JSON.stringify({ packageManager: "bun@0.0.1" }));
	const core = new Core(root);
	const check = () => runQuality(core, { check: "test", allowExecution: true }, new AbortController().signal);
	expect(await check()).toMatchObject({ status: "unavailable", raw: null });
	await Bun.write(manifest, "{");
	expect(await check()).toMatchObject({ status: "error", raw: null });
});

it("requires explicit trust before running project scripts", async () => {
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "check:types": "bun write.ts" } }));
	await Bun.write(join(root, "write.ts"), 'await Bun.write("ran","bad");');
	const denied = await cli("quality", "types");
	expect(denied.exitCode).not.toBe(0);
	expect(denied.stderr.toString()).toContain("--allow-execution");
	expect(await Bun.file(join(root, "ran")).exists()).toBe(false);
});

it("rejects traversal and directory links to sibling tests", async () => {
	await mkdir(join(base, "other"));
	await Bun.write(join(base, "other", testFile), 'throw Error("foreign");');
	await symlink(join(base, "other"), join(root, "link"), "junction");
	for (const file of ["../other/" + testFile, "link/" + testFile]) {
		const result = await run("--file", file);
		expect(result.exitCode).toBe(1);
		expect(result.json()).toMatchObject({ status: "error", raw: null });
	}
});

it("matches the native LCOV and test outcome without writing project coverage", async () => {
	const file = join(root, "coverage/lcov.info");
	await Bun.write(file, "keep");
	const native = await $`bun test ./math.test.ts --coverage-reporter=lcov --coverage-dir=native`.cwd(root).quiet();
	const result = await run("--coverage", "--file", testFile);
	expect(result.exitCode).toBe(native.exitCode);
	const evidence = result.json();
	expect(evidence).toMatchObject({
		status: "passed",
		summary: { passed: 1, failed: 0 },
		scope: { file: testFile },
		tool: "bun",
	});
	expect(evidence.evidence).toMatchObject({ verified: false, reusable: false, reason: "unversioned" });
	expect(evidence.coverage.lcov).toBe(await readFile(join(root, "native/lcov.info"), "utf8"));
	expect(evidence.coverage.files).toContainEqual({ path: "math.ts", lines: 1, covered: 1 });
	expect(await readFile(file, "utf8")).toBe("keep");
});

it("keeps failed runs out of redirected LCOV", async () => {
	await Bun.write(join(root, "math.ts"), "export const add=()=>0;");
	const result = await cli("quality", "test", "--coverage", "--allow-execution");
	expect(result.exitCode).toBe(1);
	expect(result.stdout.toString()).toBe("");
	expect(result.stderr.toString()).toContain("sum");
});

it("surfaces failed assertions with raw diagnostics", async () => {
	await Bun.write(join(root, "math.ts"), "export const add=()=>0;");
	const failure = await run();
	expect(failure.exitCode).not.toBe(0);
	expect(failure.json()).toMatchObject({ status: "failed", summary: { passed: 0, failed: 1 } });
	expect(failure.json().raw.stderr).toContain("sum");
	expect(failure.json().findings[0].message).toContain("sum");
});

it("rejects evidence when already-dirty source changes during a project type check", async () => {
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const head = (await $`git rev-parse HEAD`.cwd(root).quiet()).text().trim();
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "check:types": "bun write.ts" } }));
	await Bun.write(join(root, "math.ts"), "// dirty");
	await Bun.write(join(root, "write.ts"), 'await Bun.write("math.ts","// changed");');
	const result = await cli("quality", "types", "--allow-execution", "--json");
	expect(result.exitCode).toBe(1);
	expect(result.json()).toMatchObject({ status: "stale", revision: { head, dirty: true }, raw: { exitCode: 0 } });
});

it("cancels a running test and releases its child process", async () => {
	const flag = join(root, "started");
	await Bun.write(
		join(root, testFile),
		'import {test} from "bun:test";test("wait",async()=>{await Bun.write("started","yes");await Bun.sleep(30000)});',
	);
	const control = new AbortController();
	const pending = runQuality(new Core(root), { check: "test", allowExecution: true, coverage: true }, control.signal);
	const observed = await Promise.race([
		pending.then(() => false),
		(async () => {
			while (!control.signal.aborted && !(await Bun.file(flag).exists())) await Bun.sleep(15);
			return true;
		})(),
	]);
	control.abort();
	expect((await pending).status).toBe("cancelled");
	expect(observed).toBe(true);
});

it("runs from the active external source, never the data folder or a sibling", async () => {
	await rm(join(root, "devkit"), { recursive: true });
	await $`git init -q`.cwd(root).quiet();
	const other = join(base, "other");
	await mkdir(other);
	await $`git init -q`.cwd(other).quiet();
	await Bun.write(join(other, testFile), 'throw Error("foreign");');
	const vault = join(base, "vault");
	await createExternal(vault, "Quality", [
		{ source: root, id: "one" },
		{ source: other, id: "two" },
	]);
	root = vault;
	const result = await cli("--project", "one", "quality", "test", "--allow-execution", "--json");
	expect(result.exitCode).toBe(0);
	expect(result.json()).toMatchObject({ status: "passed", summary: { passed: 1, failed: 0 } });
	expect((await run()).exitCode).not.toBe(0);
	const second = await cli("--project", "two", "quality", "test", "--allow-execution", "--json");
	expect(second.exitCode).not.toBe(0);
	expect(second.json().scope.project).not.toBe(result.json().scope.project);
	expect(second.json().raw.stderr).toContain("foreign");
});

it("keeps separate LCOV per profile pass and merges identical line sets once", async () => {
	await Bun.write(
		join(root, "other.test.ts"),
		'import {test,expect} from "bun:test";import {add} from "./math"; test("again",()=>expect(add(2)).toBe(3));',
	);
	await Bun.write(join(root, "devkit/quality.json"), JSON.stringify({ modules: { ".": "core" } }));
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "quality:plan:two": "bun plan.ts" } }));
	await Bun.write(
		join(root, "plan.ts"),
		'console.log(JSON.stringify([{name:"first",files:["math.test.ts"],args:["--isolate"]},{name:"second",files:["other.test.ts"]}]))',
	);
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	// The outer CI launcher is not an input of this self-contained positive reuse fixture.
	const result = await $`bun ${getTestCliPath()} quality test --allow-execution --json --profile two --coverage`
		.cwd(root)
		.env({ ...process.env, DEVKIT_TEST_CLI_BUNDLE: undefined })
		.quiet()
		.nothrow();
	const report = result.json();
	expect(report).toMatchObject({
		status: "passed",
		summary: { passed: 2, failed: 0 },
		evidence: { verified: true, reusable: true },
	});
	expect(report.invocations.map((p: { name: string }) => p.name)).toEqual(["first", "second"]);
	expect(report.inventory.campaign.status).toBe("complete");
	expect(
		new Set(report.inventory.campaign.provenance.map((o: { executionDigest: string }) => o.executionDigest)).size,
	).toBe(2);
	for (const pass of report.invocations) expect(pass.coverage.lcov).toContain("SF:math.ts");
	expect(report.aggregate).toEqual([{ path: "math.ts", lines: 1, covered: 1 }]);
	expect(report.inventory.totals).toMatchObject({ measured: 1, unmeasured: 1, lines: 1, covered: 1 });
	expect(report.inventory.sources).toContainEqual({ path: "plan.ts", module: "core", status: "unmeasured" });
	expect(report.inventory.lcov).toContain("SF:math.ts\nDA:1,1\nLF:1\nLH:1");
	expect(await Bun.file(join(root, "coverage/lcov.info")).exists()).toBe(false);
});

it("re-evaluates current coverage policy from stored CLI evidence and rejects stale selection", async () => {
	const configure = (threshold: number, file = testFile) =>
		Bun.write(
			join(root, "devkit/quality.json"),
			JSON.stringify({
				profiles: {
					quick: {
						checks: [{ id: "run", file, capabilities: ["coverage"] }],
						gates: [
							{ id: "lines", kind: "coverage", threshold },
							{ id: "missing", kind: "losses", threshold: 0, severity: "info" },
						],
					},
				},
			}),
		);
	await configure(100);
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const call = (...args: string[]) =>
		cli("quality", ...args, "--json").env({
			...process.env,
			DEVKIT_TEST_CLI_BUNDLE: undefined,
			HOME: base,
			USERPROFILE: base,
		});
	const first = await call("run", "--quality-profile", "quick", "--allow-execution");
	expect(first.exitCode).toBe(0);
	const check = first.json().checks[0];
	const report = () => call("coverage", "--history", "report", "--reference", check.reference);
	const local = await report();
	expect(local.exitCode).toBe(0);
	expect(local.json()).toMatchObject({ verdict: "passed", id: check.coverageGates.id, observation: check.snapshot });
	await configure(80);
	const updated = await report();
	expect(updated.json().policy).not.toBe(local.json().policy);
	expect(updated.json().verified).toBe(true);
	await configure(80, "different.test.ts");
	const stale = await report();
	expect(stale.exitCode).toBe(1);
	expect(stale.json()).toMatchObject({ verified: false, verdict: "blocked" });
});
it("evaluates a profile against the same private LCOV after policy changes, never after source drift", async () => {
	const profile = join(root, "devkit/quality.json");
	const config = (n: number) =>
		Bun.write(
			profile,
			JSON.stringify({
				profiles: {
					quick: {
						policy: "review",
						checks: [
							{ id: "test", file: testFile, capabilities: ["test"] },
							{ id: "lines", file: testFile, capabilities: ["coverage"] },
						],
					},
				},
				policies: {
					review: { minCoverage: n, completeReports: true, requiredSources: ["math.ts"], minMeasurement: 1 },
				},
			}),
		);
	await Bun.write(
		join(root, "math.ts"),
		"export function add(n:number){return n+1}\nexport function other(){\n return 0;\n}\n",
	);
	await config(100);
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const invoke = (...args: string[]) =>
		cli("quality", ...args, "--json").env({
			...process.env,
			DEVKIT_TEST_CLI_BUNDLE: undefined,
			HOME: base,
			USERPROFILE: base,
		});
	const named = ["--quality-profile", "quick"];
	expect((await invoke("plan", ...named)).json().jobs).toHaveLength(1);
	expect((await invoke("run", ...named)).exitCode).not.toBe(0);
	const first = await invoke("run", ...named, "--allow-execution");
	expect(first.json()).toMatchObject({
		executed: 1,
		verdict: "blocked",
		remaining: ["lines"],
		checks: [{ status: "passed", verified: true, summary: { passed: 1 } }],
	});
	const ref = first.json().checks[0].reference;
	expect((await invoke("evidence", "--reference", ref)).json()).toMatchObject({ current: true, reusable: true });
	await config(1);
	const second = await invoke("evaluate", ...named);
	expect(second.json()).toMatchObject({ executed: 0, reused: 1, verdict: "passed", checks: [{ reference: ref }] });
	expect(first.json().evaluation).not.toBe(second.json().evaluation);
	await Bun.write(join(root, "math.ts"), "export const add=()=>0;");
	const stale = await invoke("status", ...named);
	expect(stale.json()).toMatchObject({ verdict: "blocked", reused: 0, executed: 0 });
	expect(stale.exitCode).toBe(1);
});

it("rejects a planner that would execute a foreign test and preserves the raw plan", async () => {
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "quality:plan:escape": "bun plan.ts" } }));
	await Bun.write(join(base, "foreign.test.ts"), 'await Bun.write("unauthorized","bad");');
	await Bun.write(join(root, "plan.ts"), 'console.log(JSON.stringify([{name:"escape",files:["../foreign.test.ts"]}]))');
	const result = await run("--profile", "escape");
	expect(result.exitCode).not.toBe(0);
	expect(result.json()).toMatchObject({ status: "invalid-report", invocations: [] });
	expect(result.json().plan.stdout).toContain("../foreign.test.ts");
	expect(await Bun.file(join(root, "unauthorized")).exists()).toBe(false);
});

it("discards results when an ignored configuration changes without changing HEAD or status", async () => {
	await Bun.write(join(root, ".gitignore"), "tsconfig.json\n");
	await Bun.write(join(root, "tsconfig.json"), "{}");
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "check:types": "bun edit.ts" } }));
	await Bun.write(join(root, "edit.ts"), 'await Bun.write("tsconfig.json","{ }")');
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const report = await runQuality(
		new Core(root),
		{ allowExecution: true, check: "types" },
		new AbortController().signal,
	);
	expect(report).toMatchObject({
		status: "stale",
		raw: { exitCode: 0 },
		revision: { dirty: false },
		evidence: { verified: false, reusable: false },
	});
});

it("invalidates a scanner project when an ignored inherited config changes", async () => {
	const plugins = "engines/groma/plugins";
	await Bun.write(join(root, ".gitignore"), "base.json\n");
	await Bun.write(join(root, plugins, "package.json"), "{}");
	await Bun.write(join(root, plugins, "tsconfig.json"), '{"extends":"../base.json"}');
	await Bun.write(join(root, "engines/groma/base.json"), "{}");
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "check:types": "bun edit.ts" } }));
	await Bun.write(join(root, "edit.ts"), 'await Bun.write("engines/groma/base.json","{ }")');
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const report = await runQuality(
		new Core(root),
		{ allowExecution: true, check: "types" },
		new AbortController().signal,
	);
	expect(report).toMatchObject({
		status: "stale",
		raw: { exitCode: 0 },
		revision: { dirty: false },
		evidence: { verified: false, reusable: false },
	});
});

it.skipIf(process.platform === "win32")(
	"drains the process group on output overflow even without inherited pipes",
	async () => {
		await Bun.write(
			join(root, "leader.ts"),
			`const worker = Bun.spawn([process.execPath, "-e", "await Bun.sleep(30000)"], {
				stdout: "ignore", stderr: "ignore",
			});
			console.log(process.pid);
			console.log("x".repeat(128));
			await worker.exited;`,
		);
		const result = await execute(
			root,
			[process.execPath, "leader.ts"],
			new AbortController().signal,
			{},
			{ remaining: 64 },
		);
		expect(result.limitExceeded).toBe(true);
		expect(result.incomplete).toBe(true);
		const group = Number(result.stdout.split("\n")[0]);
		if (!Number.isSafeInteger(group) || group <= 1) throw new Error("Invalid process group");
		expect(() => process.kill(-group, 0)).toThrow(/ESRCH/);
	},
);

it("requires positive exit confirmation after group or descendant EPERM", async () => {
	for (const target of [-24, 25]) {
		let attempts = 0;
		const denied = Object.assign(new Error("permission denied"), { code: "EPERM" });
		const probe = (pid: number) => {
			if (pid === target && ++attempts === 1) throw denied;
			return false;
		};
		await waitForGroupExit(24, performance.now() + 1000, [25], probe);
		expect(attempts).toBe(2);
		await expect(
			waitForGroupExit(24, 0, [25], () => {
				throw denied;
			}),
		).rejects.toThrow(/Timed out/);
		await expect(
			waitForGroupExit(24, 0, [25], () => {
				throw new Error("unexpected");
			}),
		).rejects.toThrow("unexpected");
	}
});
it("fences process cleanup until the observed child PID is reclaimed even after group lookup disappears", async () => {
	const observed: number[] = [];
	let pending = true;
	const probe = (pid: number) => {
		observed.push(pid);
		if (pid < 0) return false;
		const exists = pending;
		pending = false;
		return exists;
	};
	await waitForGroupExit(24, performance.now() + 1000, [25], probe);
	expect(observed).toEqual([-24, 25, -24, 25]);
	await expect(waitForGroupExit(24, 0, [25], (pid) => pid > 0)).rejects.toThrow("Timed out");
});
it("reaps inherited writers even when the leader exits before cancellation", async () => {
	await Bun.write(
		join(root, "writer.ts"),
		'await Bun.write("pid",String(process.pid));await Bun.sleep(3000);console.log("late");',
	);
	await Bun.write(
		join(root, "leader.ts"),
		'const worker=Bun.spawn([process.execPath,"writer.ts"],{stdout:"inherit",stderr:"inherit"});worker.unref();while(!await Bun.file("pid").exists())await Bun.sleep(5);console.log("leader");process.exit(0);',
	);
	const result = await execute(root, [process.execPath, "leader.ts"], new AbortController().signal);
	expect(result.stdout.trim()).toBe("leader");
	const pid = Number(await readFile(join(root, "pid"), "utf8"));
	expect(pid).toBeGreaterThan(1);
	let alive = true;
	for (let i = 0; i < 40 && alive; i++) {
		try {
			process.kill(pid, 0);
			await Bun.sleep(20);
		} catch {
			alive = false;
		}
	}
	expect(alive).toBe(false);
});

it("rejects a changed ignored profile input even when Git reports no worktree changes", async () => {
	await Bun.write(join(root, ".gitignore"), "hidden.test.ts\n");
	await Bun.write(
		join(root, "hidden.test.ts"),
		'import {test} from "bun:test";test("edit",async()=>{await Bun.write("hidden.test.ts","// changed")});',
	);
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "quality:plan:hidden": "bun plan.ts" } }));
	await Bun.write(join(root, "plan.ts"), 'console.log(JSON.stringify([{name:"single",files:["hidden.test.ts"]}]))');
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const report = await runQuality(
		new Core(root),
		{ allowExecution: true, check: "test", profile: "hidden" },
		new AbortController().signal,
	);
	expect(report).toMatchObject({
		status: "stale",
		summary: { passed: 1 },
		revision: { dirty: false },
		evidence: { verified: false, reusable: false },
	});
});

it("preserves failing test diagnostics even without a usable LCOV payload", async () => {
	await Bun.write(join(root, testFile), 'import {test} from "bun:test";test("failure",()=>{throw Error("invalid")});');
	const report = await runQuality(
		new Core(root),
		{ allowExecution: true, check: "test", coverage: true },
		new AbortController().signal,
	);
	expect(report.evidence.reusable).toBe(false);
	expect(report.summary.failed).toBe(1);
	expect(report.inventory).toBeUndefined();
	expect(report.findings[0]?.message).toContain("failure");
	expect(report.raw?.stderr).toContain("invalid");
});

it("refuses empty execution even when Bun exits successfully", async () => {
	await Bun.write(join(root, testFile), 'import {test} from "bun:test";test.skip("platform",()=>{});');
	const result = await run("--file", testFile);
	expect(result.json()).toMatchObject({
		status: "invalid-report",
		raw: { exitCode: 0 },
		evidence: { verified: false, reusable: false },
	});
	expect(result.exitCode).toBe(1);
});

it("detects edits hidden from Git status by index flags", async () => {
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	for (const flag of ["assume-unchanged", "skip-worktree"]) {
		await $`git update-index ${"--" + flag} math.ts`.cwd(root).quiet();
		const before = await revision(root);
		await Bun.write(join(root, "math.ts"), "export const add=(n:number)=>n+1; // " + flag);
		expect((await $`git status --porcelain`.cwd(root).quiet()).text()).toBe("");
		expect(before).toMatchObject({ dirty: true, hidden: 1 });
		expect(await revision(root)).not.toEqual(before);
		await $`git update-index ${"--no-" + flag} math.ts`.cwd(root).quiet();
		await Bun.write(join(root, "math.ts"), "export const add=(n:number)=>n+1;\n");
	}
});

it("invalidates inputs after changes to config chains, installed entries and test executables", async () => {
	await Bun.write(join(root, "package.json"), JSON.stringify({ dependencies: { sample: "1.0.0" } }));
	await Bun.write(join(root, "tsconfig.json"), '{"extends":"./base.json"}');
	await Bun.write(join(root, "node_modules/sample/package.json"), '{"main":"entry.js","module":""}');
	const paths = ["base.json", "node_modules/sample/entry.js", "node_modules/sample/index.d.ts", "runner.js"];
	for (const path of paths) await Bun.write(join(root, path), "{}");
	const plan = [
		{
			name: "pass",
			args: ["--no-install", "test", "./math.test.ts"],
			env: { DEVKIT_TEST_CLI_BUNDLE: join(root, "runner.js") },
		},
	];
	const snapshot = async () =>
		fingerprint(await projectContext(new Core(root)), bunTest, { bin: process.execPath, args: [] }, {}, plan);
	for (const path of paths) {
		const before = await snapshot();
		expect(before.limitations).not.toContain("unreadable-input");
		await Bun.write(join(root, path), "{ }");
		expect(await snapshot()).not.toEqual(before);
	}
});

it("bounds combined output and aborts stalled project scripts", async () => {
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "check:types": "bun wait.ts" } }));
	await Bun.write(
		join(root, "wait.ts"),
		'process.stdout.write("x".repeat(800));process.stderr.write("y".repeat(800));await Bun.sleep(2500)',
	);
	const command = (...args: string[]) => cli("quality", "types", "--allow-execution", "--json", ...args);
	const over = (await command("--max-output-bytes", "1024")).json();
	expect(over).toMatchObject({ status: "error", raw: { incomplete: true }, evidence: { reusable: false } });
	expect(Buffer.byteLength(over.raw.stdout + over.raw.stderr)).toBeLessThanOrEqual(1024);
	const timeout = await command("--timeout-ms", "500");
	expect(timeout.json()).toMatchObject({
		status: "error",
		reason: expect.stringContaining("deadline"),
		evidence: { verified: false },
	});
	expect(timeout.exitCode).toBe(1);
	const run = timeout.json();
	if (run.raw)
		expect(run.raw.reportDiagnostics).toContainEqual({ artifact: "process", operation: "execute", reason: "timeout" });
});

it.skipIf(process.platform !== "win32")("collects a Windows probe that exits before job assignment", async () => {
	const command = [process.execPath, "--version"];
	const child = Bun.spawn(command, { cwd: root, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
	// Wait for the kernel to report exit without letting Bun process the exit notification.
	const api = dlopen("kernel32.dll", {
		OpenProcess: { args: ["u32", "bool", "u32"], returns: "u64" },
		WaitForSingleObject: { args: ["u64", "u32"], returns: "u32" },
		CloseHandle: { args: ["u64"], returns: "bool" },
	});
	const handle = api.symbols.OpenProcess(0x100000, false, child.pid);
	try {
		expect(api.symbols.WaitForSingleObject(handle, 2000)).toBe(0);
	} finally {
		if (handle) api.symbols.CloseHandle(handle);
		api.close();
	}
	const spawn = spyOn(Bun, "spawn").mockReturnValueOnce(child);
	try {
		const result = await execute(root, command, new AbortController().signal);
		expect(result.exitCode).toBe(0);
		expect(result.stdout.trim()).toBe(Bun.version);
	} finally {
		spawn.mockRestore();
	}
});

it.skipIf(process.platform !== "win32")("closing the last Windows job handle terminates a live worker", async () => {
	const job = windowsJob();
	const worker = Bun.spawn([process.execPath, "-e", "await Bun.sleep(30000)"], {
		cwd: root,
		stdout: "ignore",
		stderr: "ignore",
	});
	try {
		try {
			expect(job.attach(worker.pid)).toBe("attached");
		} finally {
			job.close();
		}
		const exit = await Promise.race([worker.exited, Bun.sleep(2000).then(() => null)]);
		expect(exit).not.toBeNull();
	} finally {
		if (worker.exitCode === null) worker.kill();
		await worker.exited;
	}
});

it("keeps passing execution distinct from reusable evidence with an opaque installation", async () => {
	await Bun.write(join(root, ".gitignore"), "node_modules/\n");
	await Bun.write(join(root, "node_modules/sample/index.js"), "export default 1;");
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const report = await runQuality(
		new Core(root),
		{ check: "test", allowExecution: true },
		new AbortController().signal,
	);
	expect(report).toMatchObject({
		status: "passed",
		revision: { dirty: false },
		evidence: { reusable: false, reason: "unverified-inputs" },
	});
	expect(report.evidence.limitations).toContain("installed-dependencies");
});

it("denies reuse and detects changes hidden by submodule ignore=all", async () => {
	const child = join(root, "vendor lib");
	await mkdir(child);
	await $`git init -q`.cwd(child).quiet();
	await Bun.write(join(child, "lib.ts"), "export const n = 1;");
	await $`git add lib.ts`.cwd(child).quiet();
	await $`git -c commit.gpgsign=false commit -qm lib`.cwd(child).quiet();
	await $`git init -q`.cwd(root).quiet();
	await $`git submodule add --name dep ./source ${"vendor lib"}`.cwd(root).quiet();
	await $`git config submodule.dep.ignore all`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const clean = (await run("--file", testFile)).json();
	expect(clean).toMatchObject({
		status: "passed",
		revision: { dirty: false },
		evidence: { verified: false, reusable: false, reason: "unverified-submodules" },
	});
	expect(clean.evidence.limitations).toContain("unverified-submodules");
	await Bun.write(join(child, "lib.ts"), "export const n = 2;");
	expect((await $`git status --porcelain`.cwd(root).quiet()).text()).toBe("");
	const edited = (await run("--file", testFile)).json();
	expect(edited).toMatchObject({
		status: "passed",
		revision: { dirty: true },
		evidence: { verified: false, reusable: false, reason: "unverified-submodules" },
	});
	expect(edited.revision.changes).not.toBe(clean.revision.changes);
	expect(edited.evidence.limitations).toContain("unverified-submodules");
});

it("keeps terminal failures and native streams when either artifact is malformed or missing", async () => {
	const junit =
		'<testsuites tests="1" failures="1" skipped="0"><testsuite file="math.test.ts" tests="1" failures="1" skipped="0"><testcase name="sum" file="math.test.ts"><failure/></testcase></testsuite></testsuites>';
	const lcov = "SF:math.ts\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
	const badBytes = new Uint8Array([0xc3, 0x28]);
	const output = {
		exitCode: 1,
		stdout: "from test",
		stderr: "(fail) sum\n0 pass\n1 fail\nRan 1 test across 1 file. [1s]",
	};
	const collect = async () =>
		(await collectResult(bunTest, { ...output }, root, [testFile], base, true, { remaining: 4096 })).result;
	const invalid = async () => {
		const result = await collect();
		expect(result).toMatchObject({
			status: "invalid-report",
			raw: output,
			summary: { failed: 1 },
			findings: [{ severity: "error", message: "sum" }],
		});
		expect(result.raw.reportErrors?.length).toBeGreaterThan(0);
		return result;
	};
	await Bun.write(join(base, "lcov.info"), lcov);
	expect((await invalid()).coverage?.lcov).toBe(lcov);
	const zeroExit = await collectResult(
		bunTest,
		{ exitCode: 0, stdout: "ok", stderr: "1 pass\n0 fail\nRan 1 test across 1 file. [1s]" },
		root,
		[testFile],
		base,
		false,
		{ remaining: 4096 },
	);
	expect(zeroExit.result).toMatchObject({
		status: "invalid-report",
		summary: { passed: 1 },
		raw: { stdout: "ok", exitCode: 0 },
	});
	expect(zeroExit.result.raw.reportDiagnostics).toEqual([
		{ artifact: "junit.xml", operation: "inspect", reason: "missing" },
	]);
	await Bun.write(join(base, "junit.xml"), badBytes);
	const decoded = await invalid();
	expect(decoded.coverage?.lcov).toBe(lcov);
	expect(decoded.raw.reportDiagnostics).toEqual([
		{ artifact: "junit.xml", operation: "decode", reason: "invalid-utf8" },
	]);
	await Bun.write(join(base, "junit.xml"), "<truncated>");
	expect((await invalid()).raw.junit).toBe("<truncated>");
	await Bun.write(join(base, "junit.xml"), junit);
	await Bun.write(join(base, "lcov.info"), badBytes);
	expect((await invalid()).raw.junit).toBe(junit);
	await Bun.write(join(base, "lcov.info"), "SF:math.ts\nDA:1,1\n");
	expect((await invalid()).raw.reportDiagnostics).toEqual([
		{ artifact: "lcov.info", operation: "validate", reason: "truncated" },
	]);
	await Bun.write(join(base, "lcov.info"), "malformed");
	expect((await invalid()).invalidLcov).toBe("malformed");
	await Bun.write(join(base, "lcov.info"), lcov);
	expect((await collect()).status).toBe("failed");
});
