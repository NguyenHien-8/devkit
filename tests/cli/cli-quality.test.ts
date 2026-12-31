import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, readFile, realpath, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/devkit.ts";
import { runQuality } from "../../src/features/code-quality/services/run.ts";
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
	const pending = runQuality(new Core(root), { check: "test", allowExecution: true }, control.signal);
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
