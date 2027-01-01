import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, realpath, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/devkit.ts";
import {
	classifySources,
	coverageInventory,
	productionFiles,
} from "../../src/features/code-quality/domain/inventory.ts";
import { evaluate } from "../../src/features/code-quality/domain/policy.ts";
import type { Provider } from "../../src/features/code-quality/domain/provider.ts";
import {
	hashQuality,
	inspectEvidence,
	inspectQuality,
	planQuality,
	profileStatus,
	qualityPlan,
	runProfile,
	runQuality,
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
