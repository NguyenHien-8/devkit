import { afterEach, beforeEach, expect, it } from "bun:test";
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWebSiteRouter, listProjects, runArchitecture } from "@devkit/architecture";
import { EMPTY_WORK_SOURCE } from "@devkit/work-source";
import {
	directory,
	directoryIdentity,
	layoutJournal,
	ownerPath,
	registry,
	scanSource,
	workspaceMarker,
} from "../../shared/external-storage.ts";
import { DevKitServer } from "../../src/app/api/index.ts";
import { Core } from "../../src/app/devkit.ts";
import { architectureRegistry } from "../../src/features/architecture/services/architecture-work.ts";
import {
	changeRegistration,
	createExternal,
	createGroup,
	discoverRepositories,
	registerProject,
	restoreLocal,
	setupProject,
} from "../../src/features/workspaces/services/external.ts";
import { configureWorkspace, managementOptions } from "../../src/features/workspaces/services/setup.ts";
import { selectWorkspaceProject } from "../../src/features/workspaces/services/workspace.ts";
import { loadWorkspaceOverviewViewModel } from "../../src/features/workspaces/tui/superproject-overview-model.ts";
import { migrateLayout, recoverLayout } from "../../src/infrastructure/storage/layout.ts";
import { copyVerified, inventory } from "../../src/infrastructure/storage/storage-transfer.ts";
import { readWorkspaceProjects } from "../../src/infrastructure/storage/workspace.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { getTestCliPath } from "../support/test-cli.ts";

const previousStateHome = process.env.XDG_STATE_HOME;
let base: string;
let root: string;
let a: string;
let b: string;
beforeEach(async () => {
	base = await realpath(await mkdtemp(join(tmpdir(), "devkit-external-")));
	process.env.XDG_STATE_HOME = join(base, "state");
	root = join(base, "vault");
	a = join(base, "one", "api");
	b = join(base, "two", "api");
	for (const path of [a, b]) {
		await mkdir(path, { recursive: true });
		expect(Bun.spawnSync(["git", "init", "-q"], { cwd: path }).exitCode).toBe(0);
	}
});
afterEach(async () => {
	if (previousStateHome === undefined) delete process.env.XDG_STATE_HOME;
	else process.env.XDG_STATE_HOME = previousStateHome;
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
	for (const folder of [root, join(root, "repo-first"), join(root, "repo-second")]) {
		expect((await new Core(folder).fs.loadConfig())?.dataVersion).toBe(DEVKIT_DATA_VERSION);
	}
	await expect(new Core(root).fs.readProjectFileText("repo-first/devkit/config.yml")).rejects.toThrow("outside");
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
		const endpoint = origin + "/api/management";
		const initial = { "X-DevKit-Setup": "1", "Content-Type": "application/json", origin };
		expect((await fetch(origin + "/api/setup", { headers: initial })).status).toBe(404);
		const session = (await fetch(endpoint, { headers: initial })).headers.get("X-DevKit-Session");
		expect(session).toBeTruthy();
		const headers = { ...initial, "X-DevKit-Session": session ?? "" };
		expect((await fetch(endpoint, { method: "POST", headers: initial, body: "{}" })).status).toBe(409);
		const setup = (source: string, mode = "create", folder = "vault") =>
			fetch(endpoint, {
				method: "POST",
				headers,
				body: JSON.stringify({ name: "Group", folder, mode, projects: [{ source, architecture: true }] }),
			});
		expect((await fetch(endpoint)).status).toBe(403);
		expect((await fetch(endpoint, { headers: { ...headers, origin: "https://example.org" } })).status).toBe(403);
		expect((await (await fetch(endpoint + "/discover", { headers })).json()).repositories).toEqual([a]);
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

it.skipIf(process.platform !== "win32")(
	"opens the browser below a Windows short directory name but rejects junctions in that path",
	async () => {
		// Ask Windows for the volume's own spelling (8.3 names can be disabled).
		const result = Bun.spawnSync(["cmd.exe", "/d", "/u", "/c", "for %I in (.) do @echo %~sI"], { cwd: base });
		expect(result.exitCode).toBe(0);
		const alias = result.stdout.toString("utf16le").trim();
		expect(await realpath(alias)).toBe(base);
		const source = join(alias, "one", "api");
		await setupProject(a, { source: a, name: "Short path" }, false);
		const server = new DevKitServer(source);
		await server.start(0, false);
		try {
			const origin = "http://127.0.0.1:" + server.getPort();
			const response = await fetch(origin + "/api/status");
			expect(response.status).toBe(200);
			expect((await response.json()).initialized).toBe(true);
			const options = await fetch(origin + "/api/management", { headers: { "X-DevKit-Setup": "1" } });
			expect(await options.json()).toMatchObject({ root: a, storage: a, sources: a, canDiscover: false });
		} finally {
			await server.stop();
		}
		const { symlink } = await import("node:fs/promises");
		await symlink(join(base, "one"), join(base, "linked"), "junction");
		expect(() => directory(join(alias, "linked", "api"))).toThrow("physical directory");
	},
);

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
	const site = await createWebSiteRouter(path, { workSourceFor: async () => EMPTY_WORK_SOURCE });
	try {
		await site.open();
		const post = (input: object) =>
			site.fetch(new Request("http://localhost/scan", { method: "POST", body: JSON.stringify(input) }));
		const { preview } = (await (await post({ action: "scan" })).json()) as {
			preview: { id: string; targets: { kind: string; id: string }[] };
		};
		const parent = preview.targets.find((item) => item.kind === "system")?.id;
		const assign = await post({ action: "assign", id: preview.id, files: ["app.fixture"], title: "Exports", parent });
		const { preview: group } = (await assign.json()) as { preview: { id: string } };
		const moved = join(base, "moved");
		await rename(a, moved);
		await changeRegistration(root, "api", "relocate", moved);
		const apply = await post({ action: "apply", id: group.id });
		expect(apply.status).toBe(409);
		expect(await apply.text()).toContain("changed");
		expect(JSON.parse(await readFile(join(path, ".devkit-scan.json"), "utf8"))).toEqual(proof);
		await rename(moved, a);
	} finally {
		await site.close();
	}
	expect((await readdir(a)).sort()).toEqual([".git", "app.fixture"]);
	expect(await readFile(join(a, "app.fixture"), "utf8")).toBe("export");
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
	const mounted = new Core(join(root, "repo-one"));
	const folder = join(root, "repo-one", "devkit", "tasks");
	await rename(folder, folder + "-saved");
	await symlink(join(root, "repo-two", "devkit", "tasks"), folder, process.platform === "win32" ? "junction" : "dir");
	expect(() => mounted.fs.tasksDir).toThrow("physical");
	await expect(selectWorkspaceProject(root, "one")).rejects.toThrow("Unsafe");
});

it("resumes a partially published checkout only when staged and published records still match", async () => {
	await createExternal(root, "Team", [{ source: a, id: "one", architecture: true }]);
	const { digest } = await restoreLocal(root, "one", a, false);
	const stage = join(a, ".devkit-restore-one");
	await mkdir(stage);
	await copyVerified(join(root, "repo-one"), stage);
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
	await configureWorkspace(access, {
		...open,
		action: "register",
		revision: (await managementOptions(access, root)).revision,
	});
	expect(await readWorkspaceProjects(root)).toHaveLength(2);
	const detach = {
		...open,
		revision: (await managementOptions(access, root)).revision,
		action: "detach" as const,
		key: "one",
	};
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

it("manages empty workspaces, imports and switches the live browser without reusing a stale tab", async () => {
	await setupProject(a, { source: a, prefix: "APP" }, false);
	const original = await readFile(join(a, "devkit", "config.yml"), "utf8");
	const server = new DevKitServer(base, { sources: base, storage: base });
	await server.start(0, false);
	try {
		const origin = "http://127.0.0.1:" + server.getPort();
		const headers = { "X-DevKit-Setup": "1", "Content-Type": "application/json", origin, "X-DevKit-Session": "" };
		let revision: string | undefined;
		const state = async () => {
			const response = await fetch(origin + "/api/management", { headers: { "X-DevKit-Setup": "1" } });
			expect(response.status).toBe(200);
			headers["X-DevKit-Session"] = response.headers.get("X-DevKit-Session") ?? "";
			const result = await response.json();
			revision = result.revision;
			return result;
		};
		const post = (data: object) =>
			fetch(origin + "/api/management", {
				headers,
				method: "POST",
				body: JSON.stringify({ mode: "open", folder: "vault", projects: [], revision, ...data }),
			});
		expect((await fetch(origin + "/api/management")).status).toBe(403);
		expect((await state()).repositories).toBeUndefined();
		expect((await (await fetch(origin + "/api/management/discover", { headers })).json()).repositories).toEqual([a, b]);
		const create = { mode: "create", name: "Team" };
		const responses = await Promise.all([post(create), post(create)]);
		expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
		expect((await state()).members).toEqual([]);
		expect(
			(await post({ action: "import", consent: true, revision: undefined, projects: [{ source: a }] })).status,
		).toBe(400);
		expect((await state()).members).toEqual([]);
		expect((await post({ action: "import", projects: [{ source: a }] })).status).toBe(400);
		expect((await post({ action: "import", consent: true, projects: [{ source: a }] })).status).toBe(200);
		const id = (await state()).members[0].id;
		expect(await readFile(join(a, "devkit", "config.yml"), "utf8")).toBe(original);
		const stale = { ...headers };
		const url = origin + "/projects/" + id + "/api/status";
		expect((await fetch(url, { headers })).status).toBe(200);
		expect((await post({ action: "detach", key: id, consent: true })).status).toBe(200);
		expect((await state()).detached[0].id).toBe(id);
		expect((await post({ action: "restore", key: id, consent: true })).status).toBe(200);
		expect((await state()).members[0].id).toBe(id);
		expect((await fetch(url, { headers: stale })).status).toBe(409);
		const open = origin + "/projects/" + id + "/api/open";
		expect((await fetch(open, { method: "POST" })).status).toBe(409);
		const blocked = await fetch(open, { headers: stale, method: "POST" });
		expect(blocked.status).toBe(409);
		expect(blocked.headers.get("X-DevKit-Stale")).toBe("1");
		expect((await fetch(open, { headers, method: "POST" })).status).toBe(204);
		expect(
			(
				await fetch(origin + "/api/management", {
					headers: stale,
					method: "POST",
					body: JSON.stringify({ mode: "open", folder: "vault", action: "detach", key: id, consent: true }),
				})
			).status,
		).toBe(409);
		const same = headers["X-DevKit-Session"];
		expect((await post({ action: "relocate", key: id, consent: true, projects: [{ source: a }] })).status).toBe(200);
		await state();
		expect(headers["X-DevKit-Session"]).toBe(same);
		expect((await post({ action: "relocate", key: id, consent: true, projects: [{ source: b }] })).status).toBe(200);
		expect((await state()).members[0].sourceRoot).toBe(b);
		expect((await post({ ...create, folder: "other" })).status).toBe(200);
		expect((await state()).members).toEqual([]);
		expect((await post({})).status).toBe(200);
		expect((await state()).members[0].id).toBe(id);
		expect(await readdir(b)).toEqual([".git"]);
	} finally {
		await server.stop();
	}
});

it("keeps a blank launch usable and refuses initialization over broken local settings", async () => {
	const server = new DevKitServer(base);
	await server.start(0, false);
	try {
		const origin = "http://127.0.0.1:" + server.getPort();
		const info = await fetch(origin + "/api/workspace");
		const headers = {
			origin,
			"Content-Type": "application/json",
			"X-DevKit-Setup": "1",
			"X-DevKit-Session": info.headers.get("X-DevKit-Session") ?? "",
		};
		const manage = () => fetch(origin + "/api/management", { headers }).then((r) => r.json());
		expect((await manage()).members).toEqual([]);
		expect((await fetch(origin + "/projects")).headers.get("content-type")).toContain("text/html");
		const path = join(base, "devkit.config.yml");
		const invalid = "devkit_data_version: v2.2.0\nprojects: wrong\n";
		await writeFile(path, invalid);
		expect((await manage()).problem).toContain("projects");
		const init = await fetch(origin + "/api/init", {
			method: "POST",
			headers,
			body: JSON.stringify({ projectName: "Unsafe" }),
		});
		expect(init.ok).toBe(false);
		expect(await readFile(path, "utf8")).toBe(invalid);
	} finally {
		await server.stop();
	}
});

it("isolates identical task IDs across live project reads, search and edits after mounting an empty workspace", async () => {
	await Bun.$`bun ${getTestCliPath()} workspace external ${root} --name Team`.cwd(base).quiet();
	expect(await readWorkspaceProjects(root)).toEqual([]);
	for (const [source, id, title] of [
		[a, "front", "Orchard"],
		[b, "back", "Summit"],
	] as const) {
		await registerProject(root, { source, id });
		const core = new Core(join(root, "repo-" + id), { enableWatchers: false });
		await core.createTaskFromInput({ title }, false);
	}
	const server = new DevKitServer(base, { sources: base, storage: base });
	await server.start(0, false);
	try {
		const origin = "http://127.0.0.1:" + server.getPort();
		const session = async () => (await fetch(origin + "/api/workspace")).headers.get("X-DevKit-Session") ?? "";
		const headers = {
			origin,
			"Content-Type": "application/json",
			"X-DevKit-Setup": "1",
			"X-DevKit-Session": await session(),
		};
		expect(
			(
				await fetch(origin + "/api/management", {
					method: "POST",
					headers,
					body: JSON.stringify({ mode: "open", folder: "vault" }),
				})
			).status,
		).toBe(200);
		headers["X-DevKit-Session"] = await session();
		const api = (id: string, path: string, init?: RequestInit) =>
			fetch(origin + "/projects/" + id + "/api/" + path, { ...init, headers });
		// Replace the data directory with an identical copy before opening watchers.
		const old = join(root, "repo-front");
		await rename(old, join(root, "parked"));
		await cp(join(root, "parked"), old, { recursive: true });
		expect(
			(await api("front", "tasks/TASK-1", { method: "PUT", body: JSON.stringify({ title: "Wrong" }) })).status,
		).toBe(409);
		headers["X-DevKit-Session"] = await session();
		expect((await (await api("front", "task/TASK-1")).json()).title).toBe("Orchard");
		expect(
			(await api("front", "tasks/TASK-1", { method: "PUT", body: JSON.stringify({ title: "Willow" }) })).status,
		).toBe(200);
		expect((await (await api("back", "task/TASK-1")).json()).title).toBe("Summit");
		expect(await (await api("front", "search?type=task&query=Willow")).json()).toHaveLength(1);
		expect(await (await api("back", "search?type=task&query=Willow")).json()).toHaveLength(0);
	} finally {
		await server.stop();
	}
});

it("refuses newly out-of-scope registrations without trapping the browser in a damaged workspace", async () => {
	await createExternal(root, "Team", [{ source: a, id: "first" }]);
	const server = new DevKitServer(base, { sources: join(base, "one"), storage: base });
	await server.start(0, false);
	try {
		const origin = "http://127.0.0.1:" + server.getPort();
		const headers = { origin, "X-DevKit-Setup": "1", "Content-Type": "application/json", "X-DevKit-Session": "" };
		const session = async () => {
			const response = await fetch(origin + "/api/workspace");
			headers["X-DevKit-Session"] = response.headers.get("X-DevKit-Session") ?? "";
		};
		const post = (body: object) =>
			fetch(origin + "/api/management", { method: "POST", headers, body: JSON.stringify(body) });
		await session();
		expect((await post({ mode: "open", folder: "vault" })).status).toBe(200);
		await session();
		await changeRegistration(root, "first", "relocate", b);
		expect((await fetch(origin + "/api/workspace", { headers })).status).toBe(422);
		expect((await fetch(origin + "/projects/first/api/status", { headers })).status).toBe(422);
		const info = await (await fetch(origin + "/api/management", { headers })).json();
		expect(info.problem).toContain("outside");
		expect(info.members).toEqual([]);
		expect((await post({ mode: "create", folder: "other", name: "Other", projects: [] })).status).toBe(200);
	} finally {
		await server.stop();
	}
});

it("offers a prior root only inside the active Browser grants", async () => {
	const { rememberOpenedRoot } = await import("../../src/infrastructure/system/preferences.ts");
	await setupProject(a, { source: a }, false);
	await createExternal(root, "Last", []);
	const server = new DevKitServer(base, { storage: base, sources: join(base, "one") });
	await server.start(0, false);
	try {
		const last = async () =>
			(
				await (
					await fetch(`http://127.0.0.1:${server.getPort()}/api/management`, { headers: { "X-DevKit-Setup": "1" } })
				).json()
			).last;
		rememberOpenedRoot(a);
		expect(await last()).toEqual({ root: a });
		rememberOpenedRoot(root);
		expect(await last()).toEqual({ root, folder: "vault" });
		await setupProject(b, { source: b }, false);
		rememberOpenedRoot(b);
		expect(await last()).toBeUndefined();
	} finally {
		await server.stop();
	}
});

it("refuses an incompatible checkout on Browser open without touching either project", async () => {
	const server = new DevKitServer(base, { storage: base, sources: base });
	const record = "devkit/tasks/task-1 - Read.md";
	const legacy = "---\nid: TASK-1\ntitle: Read\nstatus: Open\n---\n\n## Description\n\nBefore migration\n";
	for (const path of [a, b]) {
		await Bun.write(
			join(path, "devkit/config.yml"),
			"project_name: Example\nfilesystem_only: true\ndevkit_data_version: v2.0.2\n",
		);
		await Bun.write(join(path, record), legacy);
	}
	await server.start(0, false);
	try {
		const origin = `http://127.0.0.1:${server.getPort()}`;
		const url = origin + "/api/management";
		const state = await fetch(url, { headers: { "X-DevKit-Setup": "1" } });
		const headers = {
			"X-DevKit-Setup": "1",
			"X-DevKit-Session": state.headers.get("X-DevKit-Session") ?? "",
			origin,
			"Content-Type": "application/json",
		};
		const response = await fetch(url, {
			method: "POST",
			headers,
			body: JSON.stringify({ mode: "checkout", projects: [{ source: a }] }),
		});
		expect(response.status).toBe(400);
		expect(await response.text()).toContain("devkit_data_version");
		expect(await readFile(join(a, record), "utf8")).toBe(legacy);
		expect(await readFile(join(b, record), "utf8")).toBe(legacy);
	} finally {
		await server.stop();
	}
});

it("reserves detached keys even when they match an active physical directory", async () => {
	await createExternal(root, "Desk", [
		{ source: a, id: "a" },
		{ source: b, id: "repo-a" },
	]);
	expect((await selectWorkspaceProject(root, "repo-a")).id).toBe("repo-a");
	await changeRegistration(root, "repo-a", "detach");
	await expect(selectWorkspaceProject(root, "repo-a")).rejects.toThrow("Unknown");
	if (process.platform === "win32") {
		const { assertActiveDataRoot } = await import("../../src/infrastructure/storage/find-devkit-root.ts");
		await expect(assertActiveDataRoot(join(root, "REPO-repo-a"))).rejects.toThrow();
	}
	expect((await selectWorkspaceProject(root, "./repo-a")).id).toBe("a");
});

it("migrates flat group records and nested maps with the original IDs even in a workspace named projects", async () => {
	const ws = join(base, "projects");
	await createExternal(ws, "Team", [{ id: "web", source: a, architecture: true }]);
	const project = await createGroup(ws, "project", "Shop", ["web"]);
	const org = await createGroup(ws, "organization", "Shop", [project]);
	const before = registry(ws);
	const file = join(ws, workspaceMarker);
	const config = join(ws, "devkit", "config.yml");
	const web = ownerPath(ws, "web");
	const raw = await readFile(join(web, "groma", "project.md"));
	const parent = ownerPath(ws, project);
	const shared = await new Core(parent, { enableWatchers: false }).createTaskFromInput({ title: "Shared" }, false);
	await mkdir(join(ws, "projects"));
	await mkdir(join(ws, "scopes"));
	await rename(web, join(ws, "projects", "web"));
	await rename(parent, join(ws, "scopes", project));
	await rename(ownerPath(ws, org), join(ws, "scopes", org));
	await writeFile(file, JSON.stringify({ id: before.id, version: 1, groups: before.groups }));
	await writeFile(
		config,
		(await readFile(config, "utf8")).replace("./" + org + "/" + project + "/repo-web", "./projects/web"),
	);
	expect((await selectWorkspaceProject(ws, "web")).path).toBe(join(ws, "projects", "web"));
	const collision = join(ws, "scopes", project, "repo-web");
	await mkdir(collision);
	await expect(migrateLayout(ws)).rejects.toThrow("exists");
	expect(registry(ws).version).toBe(1);
	await rm(collision, { recursive: true });
	const preview = await migrateLayout(ws);
	expect(preview.owners.sort()).toEqual([org, project, "web"].sort());
	const results = await Promise.allSettled([
		migrateLayout(ws, true, preview.revision),
		migrateLayout(ws, true, preview.revision),
	]);
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect((await selectWorkspaceProject(ws, "web")).path).toBe(web);
	expect(await readFile(join(web, "groma", "project.md"))).toEqual(raw);
	expect((await new Core(parent).loadTaskById(shared.task.id))?.title).toBe("Shared");
	expect(registry(ws).groups).toEqual(before.groups);
	// A rollback must preflight every old parent before reversing even the last step.
	const flat = { id: before.id, version: 1, groups: before.groups };
	const updated = await readFile(config, "utf8");
	const steps = [];
	const after = registry(ws);
	for (const [id, child] of [
		[org, project],
		[project, "repo-web"],
		["web", ""],
	] as const) {
		const path = ownerPath(ws, id);
		steps.push({
			id,
			identity: directoryIdentity(path),
			digest: await inventory(path, (await readdir(path)).filter((n) => n !== child).sort()),
		});
	}
	const journal = {
		version: 1,
		root: directoryIdentity(ws),
		before: flat,
		after,
		config: updated.replace("./" + org + "/" + project + "/repo-web", "./projects/web"),
		updated,
		steps,
	};
	await writeFile(file, JSON.stringify(flat));
	await writeFile(join(ws, layoutJournal), JSON.stringify(journal));
	await rename(join(ws, "scopes"), join(ws, "renamed"));
	await expect(recoverLayout(ws)).rejects.toThrow();
	expect(await readFile(join(web, "groma", "project.md"))).toEqual(raw);
	await rename(join(ws, "renamed"), join(ws, "scopes"));
	expect(await recoverLayout(ws)).toBe("rolled back");
	expect((await selectWorkspaceProject(ws, "web")).path).toBe(join(ws, "projects", "web"));
});

it("refuses stale checkout reads after detachment and restoration", async () => {
	await createExternal(root, "Desk", [{ source: a, id: "web" }]);
	const data = ownerPath(root, "web");
	const old = new Core(data, { enableWatchers: false });
	await writeFile(join(a, "source.md"), "private");
	expect(await old.fs.readProjectFileText("source.md")).toBe("private");
	await changeRegistration(root, "web", "detach");
	await expect(old.fs.readProjectFileText("source.md")).rejects.toThrow();
	await changeRegistration(root, "web", "restore");
	await expect(old.fs.readProjectFileText("source.md")).rejects.toThrow();
	expect(await new Core(data).fs.readProjectFileText("source.md")).toBe("private");
});

it("revokes an already open standalone Browser when its repository is detached", async () => {
	await createExternal(root, "Team", [{ source: a, id: "web" }]);
	const path = ownerPath(root, "web");
	await new Core(path, { enableWatchers: false }).createTaskFromInput({ title: "Private" }, false);
	const server = new DevKitServer(path);
	await server.start(0, false);
	try {
		const url = "http://127.0.0.1:" + server.getPort() + "/api/tasks";
		const initial = await fetch(url);
		expect(initial.status).toBe(200);
		expect(await initial.text()).toContain("Private");
		await changeRegistration(root, "web", "detach");
		const denied = await fetch(url);
		expect(denied.status).toBe(409);
		expect(await denied.text()).not.toContain("Private");
		await changeRegistration(root, "web", "restore");
		expect((await fetch(url)).status).toBe(409);
	} finally {
		await server.stop();
	}
});
