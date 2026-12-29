import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listProjects, runArchitecture } from "@devkit/architecture";
import { EMPTY_WORK_SOURCE } from "@devkit/work-source";
import { scanSource } from "../../shared/external-storage.ts";
import { DevKitServer } from "../../src/app/api/index.ts";
import { Core } from "../../src/app/devkit.ts";
import { architectureRegistry } from "../../src/features/architecture/services/architecture-work.ts";
import {
	changeRegistration,
	createExternal,
	discoverRepositories,
	registerProject,
	restoreLocal,
	setupProject,
} from "../../src/features/workspaces/services/external.ts";
import { configureWorkspace } from "../../src/features/workspaces/services/setup.ts";
import { selectWorkspaceProject } from "../../src/features/workspaces/services/workspace.ts";
import { loadWorkspaceOverviewViewModel } from "../../src/features/workspaces/tui/superproject-overview-model.ts";
import { copyVerified } from "../../src/infrastructure/storage/storage-transfer.ts";
import { readWorkspaceProjects } from "../../src/infrastructure/storage/workspace.ts";
import { getTestCliPath } from "../support/test-cli.ts";

let base: string;
let root: string;
let a: string;
let b: string;
beforeEach(async () => {
	base = await realpath(await mkdtemp(join(tmpdir(), "devkit-external-")));
	root = join(base, "vault");
	a = join(base, "one", "api");
	b = join(base, "two", "api");
	for (const path of [a, b]) {
		await mkdir(path, { recursive: true });
		expect(Bun.spawnSync(["git", "init", "-q"], { cwd: path }).exitCode).toBe(0);
	}
});
afterEach(async () => {
	await rm(base, { recursive: true, force: true });
});

it("keeps duplicate names, shared records, source revisions and architecture mounts separate", async () => {
	expect(await discoverRepositories(base)).toEqual([a, b]);
	await createExternal(root, "Products", [
		{ source: a, id: "first", architecture: true },
		{ source: b, id: "second", architecture: true },
	]);
	await expect(selectWorkspaceProject(root, "api")).rejects.toThrow("ambiguous");
	const { path } = await selectWorkspaceProject(root, a);
	expect(scanSource(path)).toBe(a);
	await expect(new Core(root).fs.readProjectFileText("projects/first/devkit/config.yml")).rejects.toThrow("outside");
	const overview = await loadWorkspaceOverviewViewModel(root);
	expect(overview.entries.map((entry) => entry.id)).toEqual(["first", "second"]);
	expect((await listProjects(root, await architectureRegistry(root))).map((entry) => entry.key)).toEqual([
		"first",
		"second",
	]);
	const core = new Core(path, { enableWatchers: false });
	const tasks = await Promise.all(["One", "Two"].map((title) => core.createTaskFromInput({ title }, false)));
	expect(new Set(tasks.map((t) => t.task.id)).size).toBe(2);
	const first = tasks[0];
	if (!first) throw new Error("Missing first task");
	for (const data of [root, (await selectWorkspaceProject(root, "second")).path]) {
		expect(await new Core(data).loadTaskById(first.task.id)).toBeNull();
	}
	expect(await readdir(a)).toEqual([".git"]);
	const moved = join(base, "moved");
	await rename(a, moved);
	expect((await readWorkspaceProjects(root))[0]?.sourceUnavailable).toBe(true);
	expect(() => scanSource(path)).toThrow("unavailable");
	await mkdir(a);
	await expect(selectWorkspaceProject(root, a)).rejects.toThrow("Unknown project");
	expect((await selectWorkspaceProject(root, "first")).path).toBe(path);
	await changeRegistration(root, "first", "relocate", moved);
	expect(scanSource(path)).toBe(moved);
	await changeRegistration(root, "first", "detach");
	expect(await readWorkspaceProjects(root)).toHaveLength(1);
	await changeRegistration(root, "first", "restore");
	expect((await selectWorkspaceProject(root, "first")).path).toBe(path);
});

it("keeps an authored cross-project link on the combined map after a workspace scan", async () => {
	await createExternal(root, "Products", [
		{ source: a, id: "front" },
		{ source: b, id: "back" },
	]);
	// Exercise the same engine entry point as the CLI without starting a new runtime for each edit.
	const previous = process.cwd();
	const run = async (path: string, ...args: string[]) => {
		process.chdir(path);
		await runArchitecture(args, "1.1.0", async () => EMPTY_WORK_SOURCE, await architectureRegistry(path));
	};
	try {
		const front = (await selectWorkspaceProject(root, "front")).path;
		const back = (await selectWorkspaceProject(root, "back")).path;
		await run(front, "init", "Front", "--directory", "groma");
		await run(back, "init", "Back", "--directory", "groma");
		await run(front, "add", "actor", "Reader", "--overview", "Reads the service.");
		await run(back, "add", "external", "Catalog", "--overview", "Catalog service.");
		await run(
			root,
			"add",
			"relation",
			"reader",
			"back::catalog",
			"--description",
			"Browses catalog",
			"--technology",
			"HTTP",
		);
		await run(root, "scan");
	} finally {
		process.chdir(previous);
	}
	const graph = await Bun.$`bun ${getTestCliPath()} architecture view --plain`.cwd(root).quiet();
	expect(graph.text()).toContain("reader -> back::catalog | Browses catalog | HTTP");
	for (const source of [a, b]) expect(await readdir(source)).toEqual([".git"]);
});

it("imports, verifies and restores records without changing the original", async () => {
	await setupProject(a, { source: a, prefix: "APP" }, false);
	const attachment = join("devkit", "assets", "test.bin");
	await mkdir(join(a, "devkit", "assets"), { recursive: true });
	await writeFile(join(a, attachment), "content");
	const original = await readFile(join(a, "devkit", "config.yml"), "utf8");
	await createExternal(root, "Team", [{ source: a, importLocal: true, id: "data" }]);
	const data = await selectWorkspaceProject(root, "data");
	expect((await new Core(data.path).fs.loadConfig())?.filesystemOnly).toBe(true);
	const target = join(base, "local");
	expect((await restoreLocal(root, "data", target, false)).applied).toBe(false);
	await restoreLocal(root, "data", target, true);
	expect(await readFile(join(target, attachment), "utf8")).toBe("content");
	expect(await readFile(join(a, "devkit", "config.yml"), "utf8")).toBe(original);
	await expect(restoreLocal(root, "data", target, true)).rejects.toThrow("unused");
	await expect(registerProject(root, { source: a })).rejects.toThrow("already");
	await expect(registerProject(root, { source: b, id: "../out" })).rejects.toThrow("key");
});

it("authorizes setup only for the selected roots and switches the running server to the workspace", async () => {
	const server = new DevKitServer(base, { sources: join(base, "one"), storage: base });
	await server.start(0, false);
	try {
		const origin = "http://127.0.0.1:" + server.getPort();
		const endpoint = origin + "/api/setup";
		const headers = { "X-DevKit-Setup": "1", "Content-Type": "application/json", origin };
		const setup = (source: string, mode = "create", folder = "vault") =>
			fetch(endpoint, {
				method: "POST",
				headers,
				body: JSON.stringify({ name: "Group", folder, mode, projects: [{ source, architecture: true }] }),
			});
		expect((await fetch(endpoint)).status).toBe(403);
		expect((await fetch(endpoint, { headers: { ...headers, origin: "https://example.org" } })).status).toBe(403);
		expect((await (await fetch(endpoint, { headers })).json()).repositories).toEqual([a]);
		expect((await setup(b)).status).toBe(400);
		expect((await setup(a, "local")).status).toBe(400);
		expect((await setup(a, "create", "../outside")).status).toBe(400);
		expect((await setup(a)).status).toBe(200);
		const result = await (await fetch(origin + "/api/workspace")).json();
		expect(result.mode).toBe("workspace");
		expect(result.projects.some((p: { sourceRoot: string }) => p.sourceRoot === a)).toBe(true);
		expect(await readdir(a)).toEqual([".git"]);
	} finally {
		await server.stop();
	}
});

it("rejects linked data and preserves the active registry after a failed import", async () => {
	const { symlink } = await import("node:fs/promises");
	await createExternal(root, "Team", [{ source: a, id: "first" }]);
	await setupProject(b, { source: b }, false);
	await symlink(a, join(b, "devkit", "escape"), process.platform === "win32" ? "junction" : "dir");
	await expect(registerProject(root, { source: b, importLocal: true, id: "second" })).rejects.toThrow("Unsafe");
	expect((await readWorkspaceProjects(root)).map((p) => p.id)).toEqual(["first"]);
	await registerProject(root, { source: b, id: "second" });
	expect(await readWorkspaceProjects(root)).toHaveLength(2);
});

it("runs an installed scanner on the checkout and reconciles observations only in the data project", async () => {
	await writeFile(join(a, "app.fixture"), "export");
	await createExternal(root, "Team", [{ source: a, id: "api", architecture: true }]);
	const { path } = await selectWorkspaceProject(root, "api");
	expect(await new Core(path).fs.readProjectFileText("app.fixture")).toBe("export");
	const plugin = join(path, "fixture");
	await mkdir(plugin);
	const config = join(path, "groma", "config.json");
	const include = ["**/*.fixture"];
	await writeFile(
		join(plugin, "package.json"),
		JSON.stringify({
			name: "fixture",
			version: "1.0.0",
			groma: { scanner: { id: "fixture", entry: "./index.js", include } },
		}),
	);
	await writeFile(
		join(plugin, "index.js"),
		`export default {id:"fixture",async scan(root,settings,files){
 if(root!==${JSON.stringify(a)} || !files.includes("app.fixture"))throw new Error("Wrong source root");
 return {schemaVersion:1,scanner:{id:"fixture",technology:"fixture",engine:"fixture",engineVersion:"1.0.0"},roots:[{id:"test",kind:"project",name:"Test"}],files:[{file:"app.fixture",roots:["test"],symbols:[]}],diagnostics:[]};
 }}`,
	);
	await writeFile(
		config,
		JSON.stringify({
			...JSON.parse(await readFile(config, "utf8")),
			scanners: [{ id: "fixture", source: "./fixture", include }],
		}),
	);
	const result = await Bun.$`bun ${getTestCliPath()} architecture scan`.cwd(root).quiet().nothrow();
	if (result.exitCode !== 0) throw new Error(result.text() + result.stderr.toString());
	expect(result.text()).toContain("created");
	const proof = JSON.parse(await readFile(join(path, ".devkit-scan.json"), "utf8"));
	expect(proof.scanners[0].id).toBe("fixture");
	expect(proof.head).toBeNull();
	expect(await readdir(a)).toEqual([".git", "app.fixture"]);
});

it("retains the workspace after the last detach and requires an explicit apply before publishing to Git", async () => {
	await createExternal(root, "Team", [{ source: a, id: "one", architecture: true }]);
	await changeRegistration(root, "one", "detach");
	expect(await readWorkspaceProjects(root)).toHaveLength(0);
	await changeRegistration(root, "one", "restore");
	expect((await restoreLocal(root, "one", a, false)).applied).toBe(false);
	expect(await readdir(a)).toEqual([".git"]);
	await restoreLocal(root, "one", a, true);
	expect((await new Core(a).fs.loadConfig())?.projectName).toBe("api");
	expect(await readdir(a)).toContain("groma");
	await expect(restoreLocal(root, "one", a, true)).rejects.toThrow("conflicting");
	expect(await readWorkspaceProjects(root)).toHaveLength(1);
});

it("prevents a linked task folder from sharing another project's records", async () => {
	const { symlink } = await import("node:fs/promises");
	await createExternal(root, "Team", [
		{ source: a, id: "one" },
		{ source: b, id: "two" },
	]);
	const mounted = new Core(join(root, "projects", "one"));
	const folder = join(root, "projects", "one", "devkit", "tasks");
	await rename(folder, folder + "-saved");
	await symlink(
		join(root, "projects", "two", "devkit", "tasks"),
		folder,
		process.platform === "win32" ? "junction" : "dir",
	);
	expect(() => mounted.fs.tasksDir).toThrow("physical");
	await expect(selectWorkspaceProject(root, "one")).rejects.toThrow("Unsafe");
});

it("resumes a partially published checkout only when staged and published records still match", async () => {
	await createExternal(root, "Team", [{ source: a, id: "one", architecture: true }]);
	const { digest } = await restoreLocal(root, "one", a, false);
	const stage = join(a, ".devkit-restore-one");
	await mkdir(stage);
	await copyVerified(join(root, "projects", "one"), stage);
	await writeFile(join(stage, ".verified"), digest);
	await rename(join(stage, "groma"), join(a, "groma"));
	const project = join(a, "groma", "project.md");
	const original = await readFile(project);
	await writeFile(project, "user change");
	await expect(restoreLocal(root, "one", a, true)).rejects.toThrow("changed");
	expect(await readFile(project, "utf8")).toBe("user change");
	await writeFile(project, original);
	await restoreLocal(root, "one", a, true);
	expect((await new Core(a).fs.loadConfig())?.projectName).toBe("api");
	expect(await readdir(a)).not.toContain(".devkit-restore-one");
});

it("manages an existing workspace with selected checkouts and explicit detach consent", async () => {
	const access = { sources: base, storage: base };
	await createExternal(root, "Team", [{ source: a, id: "one" }]);
	const input = { mode: "open", folder: "vault", name: "", projects: [{ source: b }], consent: false } as const;
	const open = { ...input, projects: [...input.projects] };
	await configureWorkspace(access, { ...open, action: "register" });
	expect(await readWorkspaceProjects(root)).toHaveLength(2);
	const detach = { ...open, action: "detach" as const, key: "one" };
	await expect(configureWorkspace(access, detach)).rejects.toThrow("Confirm");
	await configureWorkspace(access, { ...detach, consent: true });
	expect(await readWorkspaceProjects(root)).toHaveLength(1);
});

it("serializes competing changes to the same workspace registry", async () => {
	await createExternal(root, "Team", [{ source: a, id: "one" }]);
	const results = await Promise.allSettled(["two", "another"].map((id) => registerProject(root, { source: b, id })));
	expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
	const entries = await readWorkspaceProjects(root);
	expect(entries.filter((entry) => entry.sourceRoot === b)).toHaveLength(1);
	expect(entries.find((entry) => entry.id === "one")?.sourceRoot).toBe(a);
});
