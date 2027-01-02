import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, realpath, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/devkit.ts";
import { filename } from "../../src/features/code-quality/domain/history.ts";
import {
	classifySources,
	coverageInventory,
	productionFiles,
} from "../../src/features/code-quality/domain/inventory.ts";
import { evaluate } from "../../src/features/code-quality/domain/policy.ts";
import type { Provider } from "../../src/features/code-quality/domain/provider.ts";
import {
	analyzeHistory,
	coverageStore,
	hashQuality,
	inspectEvidence,
	inspectQuality,
	planQuality,
	profileStatus,
	qualityPlan,
	runProfile,
	runQuality,
	saveRollup,
} from "../../src/features/code-quality/services/application.ts";
import { evidenceStore } from "../../src/features/code-quality/services/evidence-store.ts";
import { independent } from "../../src/features/code-quality/services/plan.ts";
import { projectContext } from "../../src/features/code-quality/services/project.ts";
import { builtins, registry, selectPlan } from "../../src/features/code-quality/services/selection.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { createTestDirOutsideRepository, safeCleanup } from "../support/test-utils.ts";

let root: string;
let core: Core;
beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("quality-provider"));
	await Bun.write(
		join(root, "devkit/config.yml"),
		"project_name: Independent\ndevkit_data_version: " + DEVKIT_DATA_VERSION + "\n",
	);
	core = new Core(root);
});
afterEach(async () => {
	try {
		if (privateFolder) await safeCleanup(privateFolder);
	} finally {
		privateFolder = undefined;
		await safeCleanup(root);
	}
});
let privateFolder: string | undefined;
let historyFolder: string | undefined;
afterEach(async () => {
	if (historyFolder) await safeCleanup(historyFolder);
	historyFolder = undefined;
});

it("binds imported Windows and POSIX reports to owner, Git and package content with explicit patch accounting", async () => {
	const { importCoverage } = await import("../../src/features/code-quality/services/import-coverage.ts");
	const { sha256 } = await import("../../src/features/code-quality/services/artifact.ts");
	await Bun.write(join(root, ".gitignore"), "coverage/\n");
	await Bun.write(join(root, "a/x.py"), "a\n");
	await Bun.write(join(root, "b/worker.rs"), "fn main(){}\n");
	await Bun.write(join(root, "obsolete.py"), "old\n");
	await commitProfile({ modules: { a: "python", b: "rust" } });
	const base = await importCoverage(core);
	if (!("revision" in base)) throw new Error("Expected checkout identity");
	await Bun.write(join(root, "a/x.py"), "a\nb\n");
	await $`git rm obsolete.py`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm change`.cwd(root).quiet();
	const current = await importCoverage(core);
	if (!("revision" in current)) throw new Error("Expected candidate");
	const raw = "SF:C:\\work\\x.py\nDA:1,0\nDA:2,3\nLH:1\nLF:2\nend_of_record\n";
	const xml =
		'<coverage lines-valid="1" lines-covered="0"><packages><package name="p"><classes><class filename="/repo/worker.rs"><lines><line number="1" hits="0"/></lines></class></classes></package></packages></coverage>';
	const campaign = { ...current, campaign: "ci", expected: ["py", "rs"], packages: { a: ["python"], b: ["rust"] } };
	const origin = { ...campaign, provider: "native", platform: "host", version: "1" };
	const python = {
		sourceRoot: "C:/work",
		origin: { ...origin, format: "lcov", scope: "py", packageRoot: "a", digest: sha256(raw) },
		file: "coverage/python.info",
		languages: ["python"],
		sources: { "C:\\work\\x.py": { path: "x.py", sha256: sha256(await Bun.file(join(root, "a/x.py")).text()) } },
	};
	const rust = {
		sourceRoot: "/repo",
		origin: { ...origin, format: "cobertura", scope: "rs", packageRoot: "b", digest: sha256(xml) },
		file: "coverage/rust.xml",
		languages: ["rust"],
		sources: {
			"/repo/worker.rs": { path: "worker.rs", sha256: sha256(await Bun.file(join(root, "b/worker.rs")).text()) },
		},
	};
	await Bun.write(join(root, python.file), raw);
	await Bun.write(join(root, rust.file), xml);
	const load = async (reports: unknown[]) => {
		await Bun.write(join(root, "coverage/manifest.json"), JSON.stringify({ ...campaign, reports }));
		return importCoverage(core, "coverage/manifest.json", base.revision);
	};
	expect(await load([python])).toMatchObject({
		status: "partial",
		missing: ["rs"],
		eligible: 2,
		totals: { unmeasured: 1 },
	});
	expect(await load([python, rust])).toMatchObject({
		status: "complete",
		zeroHit: 1,
		totals: { lines: 3, covered: 1 },
		patch: { lines: 1, covered: 1, unresolved: 0, removed: 1 },
		reusable: false,
	});
	for (const change of [
		{ sourceRoot: "C:/other" },
		{ file: "../escape" },
		{ file: "coverage/rust.xml" },
		{ origin: { ...python.origin, revision: base.revision } },
		{ origin: { ...python.origin, owner: "other" } },
		{ sources: { "C:\\work\\x.py": { path: "../a/x.py", sha256: sha256("a\nb\n") } } },
	]) {
		await expect(load([{ ...python, ...change }, rust])).rejects.toThrow();
	}
	await Bun.write(join(root, "a/x.py"), "edited\n");
	await expect(load([python, rust])).rejects.toThrow();
});

it("resolves digested generated bundles into tracked originals once and rejects stale map bytes", async () => {
	const { importCoverage } = await import("../../src/features/code-quality/services/import-coverage.ts");
	const { sha256 } = await import("../../src/features/code-quality/services/artifact.ts");
	await Bun.write(join(root, ".gitignore"), "coverage/\ndist/\n");
	for (const name of ["a", "b", "pending"]) await Bun.write(join(root, name + ".ts"), "x\n");
	await commitProfile({});
	const campaign = { ...(await importCoverage(core)), campaign: "build", expected: ["main"] };
	const raw =
		"SF:/ci/app/a.js\nDA:1,0\nDA:2,1\nLF:2\nLH:1\nend_of_record\nSF:/ci/app/b.js\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
	const sources: Record<string, unknown> = {};
	for (const name of ["a", "b"]) {
		const path = "dist/" + name + ".js";
		const original = name === "a" ? ["a.ts", "b.ts"] : ["a.ts"];
		const code = name === "a" ? "x\ny" : "x";
		const map = JSON.stringify({
			version: 3,
			file: path,
			names: [],
			sources: original,
			mappings: name === "a" ? "AAAA;ACAA" : "AAAA",
		});
		await Bun.write(join(root, path), code);
		await Bun.write(join(root, path + ".map"), map);
		sources["/ci/app/" + name + ".js"] = {
			path,
			sha256: sha256(code),
			sourceMap: {
				file: path + ".map",
				sha256: sha256(map),
				originals: Object.fromEntries(original.map((p) => [p, sha256("x\n")])),
			},
		};
	}
	const file = "coverage/report";
	await Bun.write(join(root, file), raw);
	const load = () => importCoverage(core, "coverage/index.json");
	const report = {
		sources,
		prefixes: [{ from: "/ci/app", to: "dist" }],
		languages: ["typescript"],
		file,
		origin: {
			...campaign,
			scope: "main",
			digest: sha256(raw),
			provider: "bun",
			platform: "linux",
			version: "1",
			packageRoot: ".",
		},
	};
	await Bun.write(join(root, "coverage/index.json"), JSON.stringify({ ...campaign, reports: [report] }));
	const result = await load();
	expect(result).toMatchObject({
		status: "complete",
		totals: { lines: 2, covered: 2, unmeasured: 1 },
		reusable: false,
	});
	if (!("units" in result)) throw new Error("Expected units");
	expect(result.units[0]?.mappings).toHaveLength(2);
	await Bun.write(join(root, "dist/a.js.map"), "{}");
	await expect(load()).rejects.toThrow("digest");
	await Bun.write(join(root, "dist/a.js"), "wrong");
	await expect(load()).rejects.toThrow("digest");
});
it("validates the generated file and coordinates of explicit line mappings", async () => {
	const { importCoverage } = await import("../../src/features/code-quality/services/import-coverage.ts");
	const { sha256 } = await import("../../src/features/code-quality/services/artifact.ts");
	await Bun.write(join(root, ".gitignore"), "coverage/\ndist/\n");
	await Bun.write(join(root, "a.ts"), "x\n");
	await commitProfile({});
	const campaign = { ...(await importCoverage(core)), campaign: "run", expected: ["unit"] };
	const generate = async (n: number) => {
		const raw = "SF:dist/code.js\nDA:" + n + ",1\nLF:1\nLH:1\nend_of_record\n";
		await Bun.write(join(root, "coverage/info"), raw);
		const report = {
			origin: {
				...campaign,
				platform: "linux",
				scope: "unit",
				packageRoot: ".",
				version: "1",
				provider: "bun",
				digest: sha256(raw),
			},
			file: "coverage/info",
			languages: ["typescript"],
			sources: {
				"dist/code.js": { path: "a.ts", sha256: sha256("x\n"), generatedSha256: sha256("xx"), lineMap: { [n]: 1 } },
			},
		};
		await Bun.write(join(root, "coverage/m.json"), JSON.stringify({ ...campaign, reports: [report] }));
		return importCoverage(core, "coverage/m.json");
	};
	await expect(generate(1)).rejects.toThrow();
	await Bun.write(join(root, "dist/code.js"), "xx");
	await expect(generate(900)).rejects.toThrow("location");
	expect(await generate(1)).toMatchObject({ status: "complete", totals: { lines: 1, covered: 1 } });
});
it("binds native package coverage to repository-relative paths without changing local summaries", async () => {
	await Bun.write(join(root, "pkg/src.ts"), "export const a=42;\n");
	await Bun.write(
		join(root, "pkg/case.test.ts"),
		'import {test,expect} from "bun:test";import {a} from "./src";test("answer",()=>expect(a).toBe(42));',
	);
	await commitProfile({});
	const result = await runQuality(
		core,
		{ allowExecution: true, packageRoot: "pkg", capabilities: ["test", "coverage"], file: "case.test.ts" },
		new AbortController().signal,
	);
	expect(result.status).toBe("passed");
	expect(result.inventory?.sources[0]?.path).toBe("src.ts");
	expect(result.inventory?.campaign?.identity[0]).toMatchObject({ path: "pkg/src.ts", packageRoot: "pkg" });
});
it("partitions identical paths by active repository and confines nested project rollups", async () => {
	const { coverageRollup } = await import("../../src/features/code-quality/services/rollup.ts");
	const { importCoverage } = await import("../../src/features/code-quality/services/import-coverage.ts");
	const { sha256 } = await import("../../src/features/code-quality/services/artifact.ts");
	const { createExternal, createGroup } = await import("../../src/features/workspaces/services/external.ts");
	const { scopes } = await import("../../src/features/workspaces/services/scopes.ts");
	const workspace = join(root, "store");
	const choices = ["first", "second"].map((id) => ({ id, source: join(root, id) }));
	for (const { source } of choices) {
		await Bun.write(join(source, "same.ts"), "x\n");
		await Bun.write(join(source, ".gitignore"), "coverage/\n");
		await $`git init -q`.cwd(source).quiet();
		await $`git add .`.cwd(source).quiet();
		await $`git -c commit.gpgsign=false commit -qm init`.cwd(source).quiet();
	}
	await createExternal(workspace, "Workspace", choices);
	const id = await createGroup(workspace, "project", "First", ["first"]);
	const entries = await scopes(workspace);
	const file = "coverage/manifest.json";
	for (const { id, source } of choices) {
		const entry = entries.find((s) => s.id === id);
		if (!entry) throw new Error("Missing repository");
		const c = { ...(await importCoverage(new Core(entry.path))), campaign: "run", expected: ["unit"] };
		const raw = "SF:same.ts\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
		await Bun.write(join(source, "coverage/input"), raw);
		await Bun.write(
			join(source, file),
			JSON.stringify({
				...c,
				reports: [
					{
						origin: {
							...c,
							scope: "unit",
							platform: "windows",
							provider: "test",
							packageRoot: ".",
							version: "1",
							digest: sha256(raw),
						},
						languages: ["typescript"],
						file: "coverage/input",
						sources: { "same.ts": { path: "same.ts", sha256: sha256("x\n") } },
					},
				],
			}),
		);
	}
	const project = entries.find((s) => s.id === id);
	if (!project) throw new Error("Missing project");
	expect((await coverageRollup(workspace, file)).totals.lines).toBe(2);
	const rollup = await coverageRollup(project.path, file);
	expect(rollup.totals.lines).toBe(1);
	const parent = new Core(project.path);
	const snapshot = await saveRollup(await coverageStore(parent), rollup);
	expect((await (await coverageStore(parent)).inspect(snapshot)).payload.totals.lines).toBe(1);
	await expect((await coverageStore(new Core(workspace))).inspect(snapshot)).rejects.toThrow();
	await Bun.write(join(root, "second", file), await Bun.file(join(root, "first", file)).text());
	await expect(coverageRollup(workspace, file)).rejects.toThrow("owner");
});

const gitWhitespace: Provider = {
	id: "git-whitespace",
	tool: "git",
	capabilities: ["lint"],
	requirements: "Git checkout",
	languages: ["python"],
	async discover() {
		const bin = Bun.which("git");
		return bin ? { bin, args: ["diff", "--check", "--", "*.py"] } : undefined;
	},
	version(output) {
		const version = /^git version ([\d.]+)/.exec(output.stdout)?.[1];
		if (!version) throw new Error("Invalid Git version.");
		return version;
	},
	async inputs(_project, _request, { include }) {
		await include("app.py");
	},
	parse({ stdout, exitCode }) {
		return {
			findings: exitCode ? [{ severity: "error", message: stdout }] : [],
			summary: { errors: exitCode ? 1 : 0 },
		};
	},
};
it("runs an independently registered Python whitespace check without a JS toolchain in the target", async () => {
	await Bun.write(join(root, "app.py"), "print(1)\n");
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm base`.cwd(root).quiet();
	const providers = registry([gitWhitespace]);
	const run = (allowExecution: boolean) =>
		runQuality(core, { allowExecution, capabilities: ["lint"] }, new AbortController().signal, providers);
	await expect(run(false)).rejects.toThrow("--allow-execution");
	const report = await run(true);
	expect(report).toMatchObject({
		schemaVersion: 1,
		status: "passed",
		provider: "git-whitespace",
		tool: "git",
		evidence: { verified: true },
	});
	expect(report.evidence.reference).toMatch(/^quality:v1:[a-f0-9]{64}$/);
	expect(report.execution.passes).toHaveLength(1);
	await Bun.write(join(root, "app.py"), "print(2)  \n");
	const failure = await run(true);
	expect(failure.status).toBe("failed");
	expect(failure.raw?.stdout).toContain("app.py");
	expect(failure.evidence.reference).toBeUndefined();
	for (const f of ["node_modules", "package.json", "bunfig.toml"])
		expect(await Bun.file(join(root, f)).exists()).toBeFalse();
});

it("orders explicit provider over policy over unambiguous discovery and rejects mutation", async () => {
	const other = { ...gitWhitespace, id: "other" };
	expect(() => registry([other, other])).toThrow("duplicate");
	const providers = registry([other, gitWhitespace]);
	const request = { capabilities: ["lint"] as const };
	const project = await projectContext(core);
	await expect(selectPlan(project, request, providers)).rejects.toThrow("Ambiguous");
	await expect(selectPlan(project, { capabilities: ["format"] }, providers)).rejects.toThrow("mutation");
	await expect(selectPlan(project, { capabilities: ["benchmark"] }, providers)).rejects.toThrow("Unsupported");
	const policy = join(root, "devkit/quality.json");
	await Bun.write(policy, JSON.stringify({ providers: { lint: "other" } }));
	const configured = await projectContext(core);
	expect((await selectPlan(configured, request, providers)).provider.id).toBe("other");
	expect((await selectPlan(configured, { ...request, provider: gitWhitespace.id }, providers)).provider.id).toBe(
		gitWhitespace.id,
	);
	await Bun.write(policy, '{"command":"forbidden"}');
	await expect(inspectQuality(core)).rejects.toThrow("quality.json");
});

it("keeps unsupported and unknown sources separate from measured lines and repository-specific owners", () => {
	const paths = [
		"a.rs",
		"b.py",
		"c.go",
		"d.cpp",
		"e.c",
		"f.java",
		"m.unknown",
		"engines/groma/index.ts",
		"generated/a.ts",
		"fixtures/python.spec.ts",
	];
	const policy = { include: ["**/*"], exclude: ["generated/**", "fixtures/**"] };
	expect(classifySources(paths, policy).map((s) => s.language)).toEqual([
		"rust",
		"python",
		"go",
		"cpp",
		"c",
		"typescript",
		"java",
		"unknown",
	]);
	const sources = productionFiles(paths, ["typescript"], policy);
	expect(sources.every((s) => s.module === "project")).toBeTrue();
	expect(coverageInventory(sources, new Map()).totals).toMatchObject({ lines: 0, unmeasured: 1, unsupported: 7 });
	expect(
		classifySources(["nested/mod"], { modules: { nested: "shared" }, languages: { "nested/mod": "rust" } }),
	).toEqual([{ path: "nested/mod", module: "shared", language: "rust" }]);
});

it("selects package-local tools passively and revalidates without executing profile scripts", async () => {
	const packageRoot = "packages/one";
	const folder = join(root, packageRoot);
	await Bun.write(join(folder, "package.json"), JSON.stringify({ scripts: { "quality:plan:ci": "bun touch.ts" } }));
	await Bun.write(join(folder, "touch.ts"), 'await Bun.write("touched","1")');
	await Bun.write(join(folder, "case.test.ts"), 'import {test} from "bun:test";test("selected",()=>{});');
	await Bun.write(join(root, "packages/two/case.test.ts"), 'throw Error("foreign");');
	const plan = await planQuality(core, { packageRoot, profile: "ci", capabilities: ["test", "coverage"] });
	expect(plan).toMatchObject({
		provider: "test",
		discoveryPending: true,
		args: ["--no-install", "run", "quality:plan:ci"],
	});
	expect(await Bun.file(join(folder, "touched")).exists()).toBeFalse();
	await expect(planQuality(core, { packageRoot, check: "test", file: "../two/case.test.ts" })).rejects.toThrow();
	await expect(planQuality(core, { packageRoot: "../", check: "test" })).rejects.toThrow();
	const result = await runQuality(
		core,
		{ allowExecution: true, packageRoot, capabilities: ["test"], file: "case.test.ts" },
		new AbortController().signal,
	);
	expect(result).toMatchObject({
		status: "passed",
		scope: { packageRoot, files: ["case.test.ts"] },
		evidence: { reusable: false },
	});
	await mkdir(join(folder, ".git"));
	await expect(inspectQuality(core, packageRoot)).rejects.toThrow();
	await symlink(join(root, "packages/two"), join(root, "alias"), "junction");
	await expect(inspectQuality(core, "alias")).rejects.toThrow();
});

it("binds passive revalidation to the project configuration and rejects foreign profile executables", async () => {
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { build: "bun build.ts" } }));
	const before = await inspectEvidence(core, { check: "test" });
	expect((await inspectEvidence(core, { check: "build" })).fingerprint).not.toBe(before.fingerprint);
	await Bun.write(join(root, "devkit/quality.json"), JSON.stringify({ exclude: ["custom/**"] }));
	expect((await inspectEvidence(core, { check: "test" })).fingerprint).not.toBe(before.fingerprint);
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "quality:plan:bad": "bun plan.ts" } }));
	await Bun.write(
		join(root, "plan.ts"),
		'console.log(JSON.stringify([{name:"bad",files:["case.test.ts"],env:{TEST_EXECUTABLE:"../foreign"}}]))',
	);
	await Bun.write(join(root, "case.test.ts"), 'await Bun.write("ran","1");');
	const result = await runQuality(
		core,
		{ allowExecution: true, check: "test", profile: "bad" },
		new AbortController().signal,
	);
	expect(result.status).toBe("invalid-report");
	expect(await Bun.file(join(root, "ran")).exists()).toBeFalse();
});

it("rejects nested project files and package roots across all supported config locations", async () => {
	for (const [i, marker] of [
		"devkit/config.yml",
		".devkit/config.yml",
		"devkit/config.yaml",
		"devkit.config.yml",
		".git",
	].entries()) {
		const folder = "child" + i;
		await Bun.write(join(root, folder, marker), "project_name: Nested\n");
		await Bun.write(join(root, folder, "private.test.ts"), 'throw Error("outside")');
		await expect(inspectQuality(core, folder)).rejects.toThrow();
		await expect(planQuality(core, { check: "test", file: folder + "/private.test.ts" })).rejects.toThrow();
	}
});
it("filters incompatible providers before discovery and only credits delivered capabilities", async () => {
	const project = await projectContext(core);
	const multi: Provider = { ...gitWhitespace, capabilities: ["lint", "static-analysis"] };
	expect((await selectPlan(project, { capabilities: ["lint"] }, [multi])).capabilities).toEqual(["lint"]);
	const partial: Provider = {
		...gitWhitespace,
		id: "partial",
		capabilities: ["test"],
		async discover() {
			throw new Error("must not probe");
		},
	};
	await Bun.write(join(root, "package.json"), JSON.stringify({ scripts: { "quality:plan:ci": "bun plan.ts" } }));
	const plan = await selectPlan(project, { capabilities: ["test"], profile: "ci" }, registry([partial, ...builtins]));
	expect(plan.provider.id).toBe("test");
});
it("applies owner-relative inventory policy while retaining package-relative line identities", () => {
	const sources = productionFiles(
		["src/app", "src/excluded.ts"],
		["typescript"],
		{
			languages: { "x/src/app": "typescript" },
			modules: { ".": "base", x: "pkg" },
			include: ["x/**"],
			exclude: ["**/excluded.ts"],
		},
		"x",
	);
	expect(sources).toEqual([{ path: "src/app", module: "pkg", supported: true }]);
});

async function commitProfile(config: unknown) {
	await Bun.write(join(root, "devkit/quality.json"), JSON.stringify(config));
	privateFolder = evidenceStore(await projectContext(core)).folder;
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
}

it("compares new commits without relaxing execution reuse or accepting added unmeasured sources", async () => {
	const bundle = process.env.DEVKIT_TEST_CLI_BUNDLE;
	try {
		delete process.env.DEVKIT_TEST_CLI_BUNDLE;
		const config = {
			profiles: {
				measured: {
					policy: "compare",
					checks: [{ id: "unit", capabilities: ["test", "coverage"], file: "x.test.ts" }],
				},
			},
			policies: { compare: { noCoverageRegression: true, minPatchCoverage: 100 } },
		};
		await Bun.write(
			join(root, "x.test.ts"),
			'import {test,expect} from "bun:test";import {v} from "./app";test("positive",()=>expect(v).toBeGreaterThan(0));',
		);
		await Bun.write(join(root, "app.ts"), "export const v=1;\n");
		await commitProfile(config);
		const run = (baseline?: string) => runProfile(core, "measured", { allowExecution: true, baseline });
		const history = await coverageStore(core);
		historyFolder = history.folder;
		const initial = await run();
		expect(initial.verdict).toBe("blocked");
		const ref = initial.checks[0]?.reference;
		if (!ref) throw new Error("Missing measured reference.");
		const measured = evidenceStore(await projectContext(core)).read(ref);
		expect(measured.snapshot).toBe(initial.checks[0]?.snapshot);
		if (!measured.snapshot) throw Error("Missing profile snapshot");
		expect(
			(await analyzeHistory(core, { history: "analyze", reference: ref }, new AbortController().signal)).candidate
				.snapshot,
		).toBe(measured.snapshot);
		expect((await history.list({ evidence: ref })).results.map((r) => r.id)).toEqual([measured.snapshot]);
		expect((await history.inspect(measured.snapshot)).manifest).toMatchObject({
			trust: "verified-run",
			reusable: false,
			profile: "measured",
		});
		expect((await history.cleanup({ maxDays: 0 })).protected).toContain(measured.snapshot);
		await expect(history.cleanup({ maxBytes: 0 }, true)).rejects.toThrow("protected");
		await Bun.write(join(root, "app.ts"), "export const v=2;\n");
		await $`git -c commit.gpgsign=false commit -qam candidate`.cwd(root).quiet();
		const next = await run(ref);
		expect(next).toMatchObject({
			verdict: "passed",
			executed: 1,
			reused: 0,
			checks: [{ comparison: { comparable: true }, coverage: { patch: { covered: 1, lines: 1 } } }],
		});
		const baselinePath = join(history.folder, filename(measured.snapshot) + ".json");
		const original = await Bun.file(baselinePath).text();
		await Bun.write(baselinePath, "{}");
		expect(await profileStatus(core, "measured", { baseline: ref })).toMatchObject({
			verdict: "blocked",
			executed: 0,
			checks: [{ comparison: { comparable: false } }],
		});
		await Bun.write(baselinePath, original);
		await Bun.write(join(root, "extra.ts"), "export const unmeasured=true;\n");
		await $`git add .`.cwd(root).quiet();
		await $`git -c commit.gpgsign=false commit -qm extra`.cwd(root).quiet();
		expect(await run(ref)).toMatchObject({
			verdict: "blocked",
			executed: 1,
			checks: [{ comparison: { comparable: false }, coverage: { patch: { added: 1, unresolved: 1 } } }],
		});
	} finally {
		if (bundle !== undefined) process.env.DEVKIT_TEST_CLI_BUNDLE = bundle;
	}
});

const lintStep = { id: "python", capabilities: ["lint"] as const };
it("preserves independent package order, isolates optional tool failure and rejects invalid profiles", async () => {
	const providers = registry([
		{ ...gitWhitespace, independentPackages: true },
		{ ...gitWhitespace, id: "uninstalled", discover: async () => undefined },
	]);
	for (const name of ["first", "second"]) await Bun.write(join(root, name, "app.py"), "print(1)\n");
	const checks = [
		{ ...lintStep, provider: "git-whitespace", packageRoot: "first" },
		{ ...lintStep, id: "other", provider: "git-whitespace", packageRoot: "second" },
		{ ...lintStep, id: "optional", provider: "uninstalled", required: false },
		{ ...lintStep, id: "dependent", provider: "git-whitespace", after: ["optional"], required: false },
	];
	await commitProfile({ profiles: { packages: { concurrency: 2, checks } } });
	const plan = await qualityPlan(core, "packages", providers);
	expect(plan.jobs.map((j) => j.steps[0]?.id)).toEqual(["python", "other", "optional", "dependent"]);
	expect(plan.jobs[1] && independent(plan.jobs[1], plan.jobs.slice(0, 1))).toBe(true);
	await expect(runProfile(core, "packages", { providers })).rejects.toThrow("allow-execution");
	const report = await runProfile(core, "packages", { providers, allowExecution: true });
	expect(report.checks.map((c) => c.status)).toEqual(["passed", "passed", "unavailable", "blocked"]);
	expect(report.verdict).toBe("passed");
	expect((await profileStatus(core, "packages", { providers })).verdict).toBe("blocked");
	const aborted = AbortSignal.abort();
	await expect(runProfile(core, "packages", { providers, allowExecution: true, signal: aborted })).rejects.toThrow();
	for (const step of [
		{ after: ["python"] },
		{ packageRoot: "../other" },
		{ command: "git push" },
		{ capabilities: ["format"] },
		{ provider: "foreign" },
		{ profile: "x", file: "file.ts" },
	]) {
		await Bun.write(
			join(root, "devkit/quality.json"),
			JSON.stringify({ profiles: { bad: { checks: [{ ...lintStep, ...step }] } } }),
		);
		await expect(qualityPlan(core, "bad", providers)).rejects.toThrow();
	}
});
it("validates concurrent receipts and rejects corrupted records and mismatched task or owner identities", async () => {
	const providers = registry([gitWhitespace]);
	await Bun.write(join(root, "app.py"), "print(2)\n");
	await commitProfile({ profiles: { one: { checks: [{ ...lintStep, criteria: [1] }] } } });
	const store = evidenceStore(await projectContext(core));
	const task = { id: "T-1", basis: hashQuality("a"), criteria: [1] };
	const o = { providers, allowExecution: true, task };
	await expect(runProfile(core, "one", { ...o, task: { ...task, criteria: [] } })).rejects.toThrow("criterion");
	const reports = await Promise.all([runProfile(core, "one", o), runProfile(core, "one", o)]);
	for (const report of reports) expect(report.verdict).toBe("passed");
	const status = await profileStatus(core, "one", o);
	expect(status.reused).toBe(1);
	const ref = status.checks[0]?.reference;
	if (!ref) throw Error("Missing reference");
	const body = store.read(ref);
	expect(body.passes).toHaveLength(1);
	expect(JSON.stringify(body)).not.toContain(root);
	expect((await profileStatus(core, "one", { ...o, task: { ...task, basis: hashQuality("changed") } })).verdict).toBe(
		"blocked",
	);
	const other = join(root, "separate");
	await Bun.write(join(other, "devkit/config.yml"), await Bun.file(join(root, "devkit/config.yml")).text());

	const foreign = evidenceStore(await projectContext(new Core(other)));
	expect(() => foreign.read(ref)).toThrow("Missing");
	await safeCleanup(other);
	await Bun.write(join(store.folder, ref.slice(11) + ".json"), JSON.stringify({ ...body, version: "other" }));
	expect(() => store.read(ref)).toThrow("integrity");
	expect((await profileStatus(core, "one", o)).verdict).toBe("blocked");
});
it("never uses optional coverage to satisfy a mandatory threshold", async () => {
	const path = join(root, "devkit/quality.json");
	const checks = [
		{ id: "tests", capabilities: ["test"] },
		{ id: "optional", capabilities: ["coverage"], required: false },
	];
	await Bun.write(path, JSON.stringify({ profiles: { a: { checks } } }));
	expect((await qualityPlan(core, "a")).jobs).toHaveLength(2);
	await Bun.write(
		path,
		JSON.stringify({ profiles: { a: { checks, policy: "required" } }, policies: { required: { minCoverage: 50 } } }),
	);
	await expect(qualityPlan(core, "a")).rejects.toThrow("required");
});
it("rechecks Biome inputs after a policy file changes inside a live session", async () => {
	const tool = builtins.find((p) => p.id === "biome");
	if (!tool) throw Error("Missing built-in Biome provider.");
	const bin = join(import.meta.dir, "../../node_modules/.bin", process.platform === "win32" ? "biome.exe" : "biome");
	const providers = registry([
		{
			...tool,
			async discover() {
				return { bin, args: ["lint", "--reporter=json", "devkit/quality.json"], produces: ["lint"] };
			},
		},
	]);
	const policy = { profiles: { gate: { checks: [{ id: "style", capabilities: ["lint"] }] } } };
	await commitProfile(policy);
	const options = { session: {}, providers, allowExecution: true };
	const first = await runProfile(core, "gate", options);
	expect(first.verdict).toBe("passed");
	expect((await profileStatus(core, "gate", options)).reused).toBe(1);
	await Bun.write(join(root, "devkit/quality.json"), JSON.stringify(policy, null, 2));
	expect((await profileStatus(core, "gate", options)).verdict).toBe("blocked");
});
it("evaluates measured policy conditions separately from tool success", () => {
	const step = { id: "test", capabilities: ["test"] as ["test"], coverage: true };
	const observed = {
		verified: true,
		reference: "example",
		status: "passed",
		summary: { passed: 2, failed: 0, skipped: 1 },
		lines: 10,
		covered: 7,
	};
	const rules = { noCoverageRegression: true, minCoverage: 70, maxSkipped: 0 };
	expect(evaluate(step, observed, rules).passed).toBe(false);
	const info = { ...rules, informational: ["maxSkipped"] as ["maxSkipped"] };
	expect(evaluate(step, observed, info, { ...observed, covered: 9 }).passed).toBe(false);
	expect(evaluate(step, observed, info, observed).passed).toBe(true);
	expect(evaluate(step, { ...observed, lines: 0 }, {}).passed).toBe(false);
	expect(evaluate(step, { ...observed, verified: false }, {}).passed).toBe(false);
	expect(evaluate(step, { ...observed, summary: { passed: 0, failed: 0 } }, {}).passed).toBe(false);
});
