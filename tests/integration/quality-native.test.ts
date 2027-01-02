import { afterEach, beforeEach, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { chmod, realpath } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/devkit.ts";
import type { Output } from "../../src/features/code-quality/domain/reports.ts";
import {
	coverageStore,
	inspectTool,
	planQuality,
	qualityPlan,
	runProfile,
	runQuality,
} from "../../src/features/code-quality/services/application.ts";
import { collectResult, invoke } from "../../src/features/code-quality/services/collect.ts";
import { evidenceStore } from "../../src/features/code-quality/services/evidence-store.ts";
import { projectContext } from "../../src/features/code-quality/services/project.ts";
import { builtins, selectPlan } from "../../src/features/code-quality/services/selection.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { createTestDirOutsideRepository, safeCleanup } from "../support/test-utils.ts";

let root: string;
let core: Core;
const write = (path: string, text: string) => Bun.write(join(root, path), text);
beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("native-coverage"));
	await write("devkit/config.yml", "project_name: Native\ndevkit_data_version: " + DEVKIT_DATA_VERSION + "\n");
	core = new Core(root, { enableWatchers: false });
	await $`git init -q`.cwd(root).quiet();
});
afterEach(() => safeCleanup(root));
async function commit() {
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false -c user.name=Fixture -c user.email=test@example.org commit -qm fixture`
		.cwd(root)
		.quiet();
}
const signal = new AbortController().signal;
it("measures the DevKit counter with real Node/V8 and checks canonical totals against native lines", async () => {
	await write(".node-version", await Bun.file(".node-version").text());
	await write("reports.ts", await Bun.file("src/features/code-quality/domain/reports.ts").text());
	await write(
		"counts.test.mjs",
		'import {test} from "node:test"; import assert from "node:assert/strict";import {count} from "./reports.ts";test("counts",()=>assert.equal(count(3),3));',
	);
	await commit();
	const q = { file: "counts.test.mjs", coverage: true, allowExecution: true };
	const start = performance.now();
	const plan = await planQuality(core, q);
	expect(plan.provider).toBe("node");
	const planMs = performance.now() - start;
	const r = await runQuality(core, q, signal);
	console.log("Node/V8", r.version, {
		planMs,
		collectionMs: r.execution.collectionMs,
		totalMs: r.durationMs,
		testMs: r.raw?.steps?.[0]?.durationMs,
	});
	expect(r.status).toBe("passed");
	expect(r.summary.passed).toBe(1);
	expect(r.evidence.verified).toBe(true);
	const counts = r.raw?.report?.split("\n").filter((s) => s.startsWith("DA:")) ?? [];
	expect(counts.length).toBeGreaterThan(0);
	expect(r.inventory?.campaign?.metrics.repository.lines).toMatchObject({
		found: counts.length,
		hit: counts.filter((s) => Number(s.split(",")[1]) > 0).length,
	});
	expect(r.inventory?.campaign?.units[0]?.path).toBe("reports.ts");
});
it("does not credit failed native Node tests or mismatched pins", async () => {
	await write(".node-version", "0.0.0");
	await write("bad.test.cjs", 'require("node:test").test("bad",()=>{throw Error("expected")})');
	const q = { provider: "node", file: "bad.test.cjs", coverage: true, allowExecution: true };
	expect((await runQuality(core, q, signal)).status).toBe("unavailable");
	await write(".node-version", await Bun.file(".node-version").text());
	const r = await runQuality(core, q, signal);
	expect(r.status).toBe("failed");
	expect(r.raw?.exitCode).not.toBe(0);
	expect(r.evidence.verified).toBe(false);
});
it("plans mixed packages without executing code, deduplicates and preserves optional failures", async () => {
	await write("js/.node-version", await Bun.file(".node-version").text());
	await write("js/math.test.mjs", 'throw new Error("discovery ran a test")');
	await write("other/README.md", "No toolchain");
	const check = { provider: "node", capabilities: ["test"], packageRoot: "js", file: "math.test.mjs" };
	await write(
		"devkit/quality.json",
		JSON.stringify({
			providers: { test: "test" },
			profiles: {
				mixed: {
					checks: [
						{ ...check, id: "test" },
						{ ...check, id: "cov", coverage: true },
						{ id: "missing", provider: "go", capabilities: ["test"], packageRoot: "other", required: false },
					],
				},
			},
		}),
	);
	const jobs = (await qualityPlan(core, "mixed")).jobs;
	expect(jobs).toHaveLength(2);
	expect(jobs[0]).toMatchObject({
		provider: "node",
		request: { coverage: true },
		native: { report: { format: "lcov" } },
	});
	expect(jobs[1]?.unavailable).toContain("go.mod");
	await expect(runQuality(core, { ...jobs[0]?.request, allowExecution: false }, signal)).rejects.toThrow(
		"allow-execution",
	);
	await expect(inspectTool(core, { provider: "node", allowExecution: false }, signal)).rejects.toThrow(
		"allow-execution",
	);
	await expect(planQuality(core, { ...check, capabilities: ["test"], file: "../other/README.md" })).rejects.toThrow();
});
it("keeps a measured package snapshot when an optional package lacks prerequisites", async () => {
	await write("js/.node-version", await Bun.file(".node-version").text());
	await write("js/lib.cjs", "module.exports=42;\n");
	await write(
		"js/math.test.cjs",
		'require("node:test").test("value",()=>require("node:assert/strict").equal(require("./lib.cjs"),42));',
	);
	await write("other/README.md", "Empty package");
	const check = { provider: "node", capabilities: ["test"], packageRoot: "js", file: "math.test.cjs" };
	await write(
		"devkit/quality.json",
		JSON.stringify({
			profiles: {
				mixed: {
					checks: [
						{ ...check, id: "test" },
						{ ...check, id: "cov", coverage: true },
						{ id: "optional", provider: "go", capabilities: ["test"], packageRoot: "other", required: false },
					],
				},
			},
		}),
	);
	await commit();
	const evidence = evidenceStore(await projectContext(core));
	const history = await coverageStore(core);
	try {
		const report = await runProfile(core, "mixed", { allowExecution: true });
		expect(report.checks.map((c) => c.status)).toEqual(["passed", "unavailable"]);
		expect(report.verdict).toBe("passed");
		const ref = report.checks[0]?.snapshot;
		if (!ref) throw Error("missing Node snapshot");
		expect(report.checks[0]?.gates).toHaveLength(2);
		expect((await history.inspect(ref)).manifest).toMatchObject({ trust: "verified-run", reusable: false });
	} finally {
		await safeCleanup(evidence.folder);
		await safeCleanup(history.folder);
	}
});
it("rejects duplicate default providers and keeps configured selection distinct from file discovery", async () => {
	await write("bun.lock", "{}");
	await write(".node-version", await Bun.file(".node-version").text());
	await expect(planQuality(core, { coverage: true })).rejects.toThrow("Ambiguous");
	await write("devkit/quality.json", JSON.stringify({ providers: { coverage: "node" } }));
	expect((await planQuality(core, { coverage: true })).provider).toBe("node");
	expect((await planQuality(core, { coverage: true, provider: "test" })).provider).toBe("test");
});
it("preserves completed tests when a later exporter fails and rejects foreign or invalid artifacts", async () => {
	const py = builtins.find((p) => p.id === "coverage-py");
	if (!py) throw Error("Missing python");
	const collect = async (raw: Output) =>
		collectResult(py, raw, root, [], root, true, { remaining: 4096 }, signal, {
			steps: [],
			report: { file: "lcov.info", format: "lcov" },
		});
	const passed = { exitCode: 0, stdout: "", stderr: "Ran 1 test in 0.1s\n\nOK" };
	const failed = { exitCode: 2, stderr: "export failed", stdout: "" };
	const run = await collect({
		...failed,
		steps: [
			{ ...passed, phase: "test", durationMs: 3 },
			{ ...failed, phase: "export", durationMs: 1 },
		],
	});
	expect(run.result.summary.passed).toBe(1);
	expect(run.result.status).toBe("failed");
	expect(run.result.raw.stderr).toBe("export failed");
	expect((await collect({ ...passed })).result.status).toBe("invalid-report");
	for (const path of ["../other.ts", "absent.ts", "/outside/dev.ts"]) {
		await write("lcov.info", "SF:" + path + "\nDA:1,1\nLF:1\nLH:1\nend_of_record\n");
		expect((await collect({ ...passed })).result.status).toBe("invalid-report");
	}
});
it("bounds native timeouts and cancellation and isolates concurrent private output", async () => {
	const provider = builtins.find((p) => p.id === "node");
	if (!provider) throw Error("Missing node");
	const invokeTest = (code: string, signal: AbortSignal) =>
		invoke(
			root,
			{
				version: 1,
				provider,
				capabilities: ["test"],
				coverage: false,
				tool: {
					bin: process.execPath,
					args: [],
					native: {
						steps: [{ phase: "test", bin: process.execPath, args: ["-e", code, "{output}"] }],
						report: { file: "unused.info", format: "lcov" },
					},
				},
			},
			{ name: "sample", args: [] },
			signal,
			{ remaining: 8192 },
		);
	const code =
		'console.log(process.argv.at(-1));console.log("# tests 1\\n# pass 1\\n# fail 0\\n# skipped 0\\n# todo 0\\n# cancelled 0")';
	const [a, b] = await Promise.all([invokeTest(code, signal), invokeTest(code, signal)]);
	expect(a.result.status).toBe("passed");
	expect(b.result.status).toBe("passed");
	const paths = [a, b].map((v) => v.result.raw.stdout.split("\n")[0]?.trim() ?? "");
	expect(paths[0]).not.toBe(paths[1]);
	for (const path of paths) expect(existsSync(path)).toBe(false);
	const controller = new AbortController();
	const running = invokeTest("setInterval(()=>{},50)", controller.signal);
	setTimeout(() => controller.abort(), 100);
	expect((await running).result.status).not.toBe("passed");
	expect((await invokeTest("setInterval(()=>{},50)", AbortSignal.timeout(150))).result.status).not.toBe("passed");
});
it("resolves every native coverage plan with inert tools and validates compound artifact names", async () => {
	const suffix = process.platform === "win32" ? ".exe" : "";
	const bins =
		"node python python3 cargo cargo-llvm-cov clang llvm-profdata llvm-cov gcc gcov gcovr java mvn gradle go dotnet swift dart php ruby".split(
			" ",
		);
	for (const name of bins) {
		const path = "bin/" + name + suffix;
		await write(path, "inert");
		await chmod(join(root, path), 0o755);
	}
	for (const name of [
		"Cargo.toml",
		"Cargo.lock",
		"main.c",
		"test.rb",
		"obj/project.assets.json",
		"node_modules/vitest/vitest.mjs",
		"vendor/bin/phpunit",
		"Package.swift",
		"test/bin/test.dart",
		"coverage/bin/format_coverage.dart",
		"bin/cache/flutter_tools.snapshot",
		"bin/cache/dart-sdk/bin/dart" + suffix,
	])
		await write(name, "fixture");
	for (const name of ["vitest", "@vitest/coverage-v8", "@vitest/coverage-istanbul"])
		await write("node_modules/" + name + "/package.json", '{"version":"4.0.1"}');
	for (const name of ["pom.xml", "build.gradle"]) await write(name, "jacoco DEVKIT_BUILD_DIR DEVKIT_COVERAGE_FILE");
	await write(
		".dart_tool/package_config.json",
		JSON.stringify({ packages: ["test", "coverage"].map((name) => ({ name, rootUri: "../" + name + "/" })) }),
	);
	await write("app.csproj", "coverlet.collector");
	await write("go.mod", "module example.org/sample");
	await write("Gemfile.lock", "simplecov-lcov");
	const project = await projectContext(core);
	const env = { PATH: process.env.PATH, FLUTTER_ROOT: process.env.FLUTTER_ROOT };
	try {
		process.env.PATH = join(root, "bin");
		process.env.FLUTTER_ROOT = root;
		for (const { id } of builtins.filter((p) => p.native)) {
			if (id === "flutter" || id === "dart")
				await write("pubspec.yaml", id === "flutter" ? "  flutter_test:" : "name: example");
			const file = id === "simplecov" ? "test.rb" : ["clang", "gcc"].includes(id) ? "main.c" : undefined;
			const request = { provider: id, coverage: true, file };
			const plan = await selectPlan(project, request);
			expect(plan.provider.id).toBe(id);
			expect(plan.tool.native?.steps.filter((s) => s.phase === "test")).toHaveLength(1);
			expect(plan.tool.native?.report.file).toBeTruthy();
			if (id === "dotnet") expect(plan.tool.native?.report.file).toBe("coverage.cobertura.xml");
		}
	} finally {
		for (const [key, value] of Object.entries(env))
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
	}
});
