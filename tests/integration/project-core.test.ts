import { afterEach, beforeEach, expect, it } from "bun:test";
import { link, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { isFileLockHeld } from "../../shared/file-lock.ts";
import { Core } from "../../src/app/devkit.ts";
import { serveMcp } from "../../src/app/mcp/server.ts";
import { openTools } from "../../src/app/mcp/tools.ts";
import { scopeMap } from "../../src/features/architecture/services/scope-map.ts";
import { taskRevision } from "../../src/features/tasks/domain/task-fields.ts";
import { countLeafReposInSubtree } from "../../src/features/workspaces/domain/subproject-tree.ts";
import {
	changeRegistration,
	createExternal,
	createGroup,
	discoverAndRegister,
	moveMember,
	registerProject,
	renameScope,
	withScopeLocks,
} from "../../src/features/workspaces/services/external.ts";
import { resolveScope, scopes, subtree } from "../../src/features/workspaces/services/scopes.ts";
import {
	configureWorkspace,
	managementOptions,
	type SetupInput,
} from "../../src/features/workspaces/services/setup.ts";
import { findDevKitContext } from "../../src/infrastructure/storage/find-devkit-root.ts";
import { mapWorkspaceProjects } from "../../src/infrastructure/storage/workspace.ts";
import { getTestCliPath } from "../support/test-cli.ts";

let base: string;
let root: string;
let a: string;
let b: string;
beforeEach(async () => {
	base = await realpath(await mkdtemp(join(tmpdir(), "devkit-core-")));
	root = join(base, "store");
	a = join(base, "left", "service");
	b = join(base, "right", "service");
	for (const path of [a, b]) {
		await mkdir(path, { recursive: true });
		expect(Bun.spawnSync(["git", "init", "-q"], { cwd: path }).exitCode).toBe(0);
	}
});
afterEach(async () => {
	await rm(base, { recursive: true, force: true });
});

it("resolves duplicate names by checkout, keeps scoped records when moving membership and rejects invalid ownership", async () => {
	await createExternal(root, "Office", []);
	expect(await scopes(root)).toHaveLength(1);
	const [first, second] = await discoverAndRegister(root, base);
	if (!first || !second) throw new Error("Missing checkout");
	expect(await discoverAndRegister(root, base)).toEqual([]);
	const awaited = await scopes(root);
	expect(() => resolveScope(awaited, "service")).toThrow("ambiguous");
	const p = await createGroup(root, "project", "Product", [first, second]);
	const org = await createGroup(root, "organization", "One", [p]);
	const entries = await scopes(root);
	const data = resolveScope(entries, undefined, a);
	expect(data.treePath).toBe(`${org}/${p}/${first}`);
	expect(subtree(entries, resolveScope(entries, org))).toHaveLength(4);
	const project = resolveScope(entries, p);
	const record = await new Core(project.path).createTaskFromInput({ title: "Shared" }, false);
	await expect(createGroup(root, "project", "Other", [first])).rejects.toThrow("assigned");
	await moveMember(root, second, ".");
	const p2 = await createGroup(root, "project", "Product", [second]);
	const org2 = await createGroup(root, "organization", "Two", [p2]);
	await expect(moveMember(root, first, p2)).rejects.toThrow("last member");
	await renameScope(root, p, "Renamed");
	expect(resolveScope(await scopes(root), "Renamed").id).toBe(p);
	expect((await new Core(project.path).loadTaskById(record.task.id))?.title).toBe("Shared");
	expect(await new Core(data.path).loadTaskById(record.task.id)).toBeNull();
	expect(resolveScope(await scopes(root), second).ancestors?.[0]?.id).toBe(org2);
	const moved = join(base, "moved");
	await rename(a, moved);
	await changeRegistration(root, first, "relocate", moved);
	expect(resolveScope(await scopes(root), undefined, moved).id).toBe(first);
	const independent = await openTools(root, org2, []);
	await writeFile(join(project.path, "devkit/config.yml"), "broken");
	expect(await independent.call("resolve_scope", { scope: second }, new AbortController().signal)).toHaveProperty(
		"id",
		second,
	);
	await expect(openTools(root, p, [])).rejects.toThrow("unavailable");
	const file = join(root, ".devkit-workspace.json");
	const invalid = JSON.parse(await readFile(file, "utf8"));
	invalid.groups[0].members.push("../outside");
	await writeFile(file, JSON.stringify(invalid));
	await expect(scopes(root)).rejects.toThrow("membership");
});

it("inspects project and organization supergraphs, refreshing only the changed dependency evidence", async () => {
	await createExternal(
		root,
		"Office",
		[
			{ id: "web", source: a, architecture: true },
			{ id: "api", source: b, architecture: true },
		],
		"Product",
	);
	const project = (await scopes(root)).find((entry) => entry.kind === "project");
	if (!project) throw new Error("Missing project");
	const org = await createGroup(root, "organization", "Team", [project.id]);
	const proc = Bun.spawn(
		[process.execPath, getTestCliPath(), "architecture", "add", "actor", "Reader", "--overview", "Reads a service."],
		{ cwd: join(root, org, project.id, "repo-web"), stdout: "pipe", stderr: "pipe" },
	);
	const error = await new Response(proc.stderr).text();
	if (await proc.exited) throw new Error(error);

	await writeFile(join(b, "package.json"), JSON.stringify({ name: "example" }));
	await writeFile(join(a, "package.json"), JSON.stringify({ dependencies: { example: "*" } }));
	await writeFile(join(a, "main.ts"), 'import "example"; fetch("/products")');
	await writeFile(join(b, "openapi.json"), JSON.stringify({ openapi: "3.1.0", paths: { "/products": { get: {} } } }));
	const entries = await scopes(root);
	for (const key of [org, project.id]) {
		const map = await scopeMap(subtree(entries, resolveScope(entries, key)));
		expect(map.graph.elements.map((item) => item.title)).toContain("Reader");
		expect(map.evidence.map((e) => e.kind).sort()).toEqual(["dependency", "endpoint", "import"]);
		expect(map.evidence.every((e) => e.status === "inferred" && e.source === "web" && e.target === "api")).toBe(true);
	}
	await writeFile(join(b, "openapi.json"), JSON.stringify({ openapi: "3.1.0", paths: { "/products": { post: {} } } }));
	expect((await scopeMap(entries)).evidence.map((edge) => edge.kind).sort()).toEqual(["dependency", "import"]);
	await writeFile(join(a, "main.ts"), "");
	expect((await scopeMap(entries)).evidence.map((e) => e.kind)).toEqual(["dependency"]);
	expect((await scopeMap([resolveScope(entries, "api")])).evidence).toEqual([]);
});

it("pins grants and record revisions across agents, cancellation, detach and restore", async () => {
	await createExternal(root, "Office", [
		{ id: "a", source: a },
		{ id: "b", source: b },
	]);
	const entries = await scopes(root);
	const service = await openTools(root, ".", ["a", "b"]);
	const restricted = await openTools(root, "a", []);
	const signal = new AbortController().signal;
	const create = (id: string) => ({
		scope: id,
		scopeRevision: resolveScope(entries, id).revision,
		title: "Work",
		confirm: true,
	});
	const call = (id: string) => service.call("create_task", create(id), signal);
	await expect(restricted.call("quality_query", { scope: "b" }, signal)).rejects.toThrow("unavailable");
	await expect(restricted.call("records", { scope: "b" }, signal)).rejects.toThrow("unavailable");
	await expect(restricted.call("create_task", create("a"), signal)).rejects.toThrow("Invalid tool");
	const [left, right] = await Promise.all([call("a"), call("b")]);
	if (!("task" in left && "task" in right)) throw new Error("Expected tasks");
	expect(left.task.id).toBe(right.task.id);
	const human = new Core(resolveScope(entries, "a").path);
	await human.updateTaskFromInput(left.task.id, { title: "Human" }, false);
	await expect(
		service.call("edit_task", { ...create("a"), id: left.task.id, revision: left.task.revision }, signal),
	).rejects.toThrow("changed");
	const control = new AbortController();
	await withScopeLocks(root, ["a"], async () => {
		const operation = service.call("create_task", create("a"), control.signal);
		control.abort();
		await expect(operation).rejects.toThrow();
	});
	expect((await human.loadWorkingCopyTasks()).map((t) => t.title)).toEqual(["Human"]);
	await changeRegistration(root, "a", "detach");
	const detached = await scopes(root);
	expect(await restricted.resources()).toEqual([]);
	expect(await restricted.call("scopes", {}, signal)).toMatchObject({ scopes: [] });
	await expect(restricted.call("records", { scope: "a" }, signal)).rejects.toThrow("unavailable");
	await expect(findDevKitContext(human.fs.rootDir)).rejects.toThrow("Detached");
	expect(() => resolveScope(detached, undefined, human.fs.rootDir)).toThrow();
	await changeRegistration(root, "a", "restore");
	await expect(call("a")).rejects.toThrow("unavailable");
	expect(await call("b")).toHaveProperty("task");
});

const metadata = {
	"io.modelcontextprotocol/protocolVersion": "2026-07-28",
	"io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
	"io.modelcontextprotocol/clientCapabilities": {},
};
function request(id: number, method: string, params: object = {}) {
	return { jsonrpc: "2.0", id, method, params: { _meta: metadata, ...params } };
}

// Closing stdin cancels in-flight requests. Keep it open until the last expected response.
async function exchange(messages: unknown[], count: number, flags: string[] = []) {
	const proc = Bun.spawn([process.execPath, getTestCliPath(), "--workspace-root", root, "mcp", ...flags], {
		cwd: base,
		stdin: "pipe",
		stdout: "pipe",
		stderr: "pipe",
	});
	const stderr = new Response(proc.stderr).text();
	let output = "";
	try {
		proc.stdin.write(messages.map((m) => (typeof m === "string" ? m : JSON.stringify(m))).join("\n") + "\n");
		await proc.stdin.flush();
		const decoder = new TextDecoder();
		for await (const chunk of proc.stdout) {
			output += decoder.decode(chunk, { stream: true });
			if (output.split("\n").length > count) proc.stdin.end();
		}
	} finally {
		proc.stdin.end();
	}
	expect(await stderr).toBe("");
	expect(await proc.exited).toBe(0);
	expect(output).not.toContain(JSON.stringify(base).slice(1, -1));
	const frames = output
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	expect(frames).toHaveLength(count);
	return frames.sort((l, r) => l.id - r.id);
}

it("discovers MCP over stdio and returns scoped resources, search and structured denials", async () => {
	await createExternal(root, "Office", [{ source: a, id: "front" }]);
	const replies = await exchange(
		[
			request(1, "server/discover"),
			request(2, "tools/list"),
			request(3, "resources/read", { uri: "devkit://workspace/scopes" }),
			request(4, "tools/call", { name: "search", arguments: { scope: "front", query: "test" } }),
			request(5, "tools/call", { name: "records", arguments: { scope: "../outside" } }),
			request(6, "tools/call", { name: "records", arguments: { scope: "front", path: a } }),
			request(7, "resources/read", { uri: "devkit://records/scope/front" }),
			request(8, "resources/read", { uri: "devkit://records/scope/missing" }),
		],
		8,
	);
	expect(replies[0].result.supportedVersions).toEqual(["2026-07-28"]);
	expect(replies[0].result.capabilities).toMatchObject({ tools: {}, resources: {} });
	expect(
		replies[1].result.tools.every((tool: { annotations: { readOnlyHint: boolean } }) => tool.annotations.readOnlyHint),
	).toBe(true);
	expect(JSON.parse(replies[2].result.contents[0].text).scopes[1].id).toBe("front");
	expect(replies[3].result.structuredContent.result[0].owner).toBe("front");
	expect(replies[4].error.code).toBe(-32602);
	expect(replies[5].error.code).toBe(-32602);
	expect(JSON.parse(replies[6].result.contents[0].text).result[0].owner).toBe("front");
	expect(replies[7].error).toMatchObject({ code: -32602, data: { uri: "devkit://records/scope/missing" } });
});

it("resolves a nested source directory for CLI writes while MCP reads a different scope", async () => {
	await createExternal(
		root,
		"Office",
		[
			{ id: "a", source: a },
			{ id: "b", source: b },
		],
		"Product",
	);
	const cwd = join(a, "src");
	await mkdir(cwd);
	const service = await openTools(root, "b", []);
	const signal = new AbortController().signal;
	const cli = Bun.spawn([process.execPath, getTestCliPath(), "--workspace-root", root, "task", "create", "Only left"], {
		cwd,
		stdout: "pipe",
		stderr: "pipe",
	});
	const [exit, error, result] = await Promise.all([
		cli.exited,
		new Response(cli.stderr).text(),
		service.call("records", { scope: "b" }, signal),
	]);
	if (exit) throw new Error(error);
	expect(result).toMatchObject({ scope: "b", result: [{ owner: "b", tasks: [] }] });
	const entries = await scopes(root);
	expect((await new Core(resolveScope(entries, "a").path).loadWorkingCopyTasks()).map((task) => task.title)).toEqual([
		"Only left",
	]);
	expect(await Bun.file(join(a, "devkit/config.yml")).exists()).toBe(false);
	await mkdir(join(cwd, ".git"));
	expect(() => resolveScope(entries, undefined, cwd)).toThrow();
	await writeFile(join(resolveScope(entries, "a").path, "devkit/config.yml"), "broken");
	expect(await service.call("records", { scope: "b" }, signal)).toMatchObject({ scope: "b" });
	await expect(openTools(root, "a", [])).rejects.toThrow("unavailable");
});

it("preserves exact keys, skips detached checkouts and validates the entire discovery batch before publishing", async () => {
	await createExternal(root, "Workspace", [{ id: "a--b", source: b }]);
	const project = await createGroup(root, "project", "Shared", ["a--b"]);
	await changeRegistration(root, "a--b", "detach");
	const [added] = await discoverAndRegister(root, base);
	expect(added).toBeTruthy();
	expect((await scopes(root)).some((item) => item.id === "a--b")).toBe(false);
	await changeRegistration(root, "a--b", "restore");
	expect(resolveScope(await scopes(root), "a--b").parentId).toBe(project);
	const foreign = join(base, "other-store");
	await createExternal(foreign, "Other", []);
	await mkdir(join(b, "devkit"));
	await writeFile(join(b, "devkit/config.yml"), "invalid");
	await expect(discoverAndRegister(foreign, base)).rejects.toThrow("Review existing data");
	expect(await scopes(foreign)).toHaveLength(1);
	expect(await discoverAndRegister(foreign, a)).toHaveLength(1);
});

it("manages nested Dashboard owners with revision checks and counts zero after the last repository detaches", async () => {
	await createExternal(root, "Office", [
		{ id: "a", source: a },
		{ id: "b", source: b },
	]);
	const access = { storage: base, sources: base };
	const options = () => managementOptions(access, root);
	const input = {
		mode: "open",
		folder: "store",
		projects: [],
		consent: true,
		name: "Shared",
		revision: (await options()).revision,
	} as const;
	const group = { ...input, projects: [], action: "project" as const, members: ["a", "b"] };
	await configureWorkspace(access, group);
	const project = (await options()).members.find((m) => m.kind === "project");
	if (!project) throw new Error("Missing project");
	await expect(configureWorkspace(access, { ...group, action: "rename", key: project.id })).rejects.toThrow("changed");
	const change = async (action: SetupInput["action"], params: Partial<SetupInput>) =>
		configureWorkspace(access, { ...input, projects: [], action, revision: (await options()).revision, ...params });
	await change("organization", { members: [project.id] });
	const org = (await options()).members[0];
	if (!org) throw new Error("Missing organization");
	expect(org.kind).toBe("organization");
	await change("rename", { key: project.id, name: "Renamed" });
	const mounted = join(org.path, project.id);
	expect(resolveScope(await scopes(mounted), ".").id).toEqual(project.id);
	expect(countLeafReposInSubtree((await options()).members, org.id)).toBe(2);
	await expect(change("detach", { key: project.id })).rejects.toThrow("Unknown project");
	await change("move", { key: "b", parent: "." });
	const stale = new Core(join(mounted, "repo-a"));
	const oldConfig = await stale.fs.loadConfig();
	if (!oldConfig) throw new Error("Missing config");
	await change("detach", { key: "a" });
	expect(countLeafReposInSubtree((await options()).members, org.id)).toBe(0);
	expect((await options()).detached[0]).toMatchObject({ id: "a", parentId: project.id, kind: "repository" });
	await change("restore", { key: "a" });
	await expect(stale.fs.saveConfig({ ...oldConfig, projectName: "Wrong" })).rejects.toThrow("changed");
	await expect(stale.createTaskFromInput({ title: "Rejected" }, false)).rejects.toThrow();
	expect(await new Core(join(mounted, "repo-a")).loadWorkingCopyTasks()).toHaveLength(0);
});

it("pages scoped records and restricts confirmed management to exact fresh grants", async () => {
	await createExternal(root, "Office", [
		{ id: "a", source: a },
		{ id: "b", source: b },
	]);
	const service = await openTools(root, ".", ["a"], true);
	const limited = await openTools(root, ".", ["a"]);
	const signal = new AbortController().signal;
	const entries = await scopes(root);
	const first = resolveScope(entries, "a");
	const core = new Core(first.path);
	const { task } = await core.createTaskFromInput({ title: "Alpha", labels: ["red"] }, false);
	await core.createTaskFromInput({ title: "Bravo" }, false);
	await new Core(resolveScope(entries, "b").path).createTaskFromInput({ title: "Private" }, false);
	const query = { scope: "a", type: "task" };
	expect(await service.call("records", { ...query, limit: 1 }, signal)).toMatchObject({
		result: [{ owner: "a", nextOffset: 1 }],
	});
	expect(await service.call("records", { ...query, limit: 1, offset: 1 }, signal)).toMatchObject({
		result: [{ owner: "a", tasks: [{ title: "Bravo" }] }],
	});
	expect(await service.call("records", { ...query, label: "red" }, signal)).toMatchObject({
		result: [{ owner: "a", tasks: [{ id: task.id }] }],
	});
	await expect(service.call("records", { ...query, limit: 101 }, signal)).rejects.toThrow("Invalid");
	expect(await service.call("get_record", { ...query, id: task.id, scope: "b" }, signal)).toMatchObject({
		result: [{ owner: "b", record: { title: "Private" } }],
	});
	await expect(service.call("get_record", { ...query, id: "1" }, signal)).rejects.toThrow("not found");
	const edit = {
		scope: "a",
		scopeRevision: first.revision,
		id: task.id,
		revision: taskRevision(task),
		confirm: true,
		appendNotes: "Checked\nsecond line",
		status: "In Progress",
		addAc: "Code works",
	};
	await expect(limited.call("manage_task", edit, signal)).rejects.toThrow("Invalid tool");
	await expect(service.call("manage_task", { ...edit, scope: "b" }, signal)).rejects.toThrow("denied");
	await expect(service.call("manage_task", { ...edit, confirm: false }, signal)).rejects.toThrow("Invalid");
	await expect(service.call("manage_task", { ...edit, scopeRevision: "stale" }, signal)).rejects.toThrow("changed");
	const result = await service.call("manage_task", edit, signal);
	if (!("task" in result)) throw new Error("Missing task");
	expect(result.task).toMatchObject({
		status: "In Progress",
		acceptanceCriteriaItems: [{ text: "Code works", checked: false }],
	});
	await expect(service.call("manage_task", edit, signal)).rejects.toThrow("changed");
	const config = await core.fs.loadConfig();
	if (!config) throw new Error("Missing config");
	await core.fs.saveConfig({ ...config, onStatusChange: "echo forbidden" });
	await expect(
		service.call("manage_task", { ...edit, revision: result.task.revision, status: "To Do" }, signal),
	).rejects.toThrow();
	expect((await core.loadTaskById(task.id))?.status).toBe("In Progress");
});

it("rejects replaced Git metadata and discovers hidden YAML records without importing them", async () => {
	await createExternal(root, "Office", [{ id: "a", source: a }]);
	await rename(join(a, ".git"), join(a, "old-git"));
	expect(Bun.spawnSync(["git", "init", "-q"], { cwd: a }).exitCode).toBe(0);
	const entries = await scopes(root);
	expect(resolveScope(entries, "a").sourceUnavailable).toBe(true);
	expect(countLeafReposInSubtree(entries)).toBe(0);
	await mkdir(join(b, ".devkit"));
	await writeFile(join(b, ".devkit/config.yaml"), "private");
	await expect(discoverAndRegister(root, b)).rejects.toThrow("Review existing data");
	expect(await scopes(root)).toHaveLength(2);
});

it("does not retarget a detached key or accept concurrent Dashboard edits from one snapshot", async () => {
	await createExternal(root, "Office", [
		{ id: "a", source: a },
		{ id: "b", name: "a", source: b },
	]);
	await changeRegistration(root, "a", "detach");
	const access = { storage: base, sources: base };
	const { revision } = await managementOptions(access, root);
	const awaited = await scopes(root);
	expect(() => resolveScope(awaited, "a")).toThrow();
	const results = await Promise.allSettled(
		["one", "two"].map((name) =>
			configureWorkspace(access, {
				folder: "store",
				mode: "open",
				action: "rename",
				key: "b",
				projects: [],
				consent: true,
				revision,
				name,
			}),
		),
	);
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
});

it("rejects legacy sessions, batches and invalid cursors and cancels work on modern stdio", async () => {
	await createExternal(root, "Team", [{ id: "a", source: a }]);
	const frames = await exchange(
		[
			"{broken",
			{
				jsonrpc: "2.0",
				id: 1,
				method: "initialize",
				params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } },
			},
			[request(6, "tools/list"), request(7, "tools/list")],
			request(2, "tools/call", { name: "records", arguments: { scope: "a" } }),
			{ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 2 } },
			request(3, "tools/list"),
			request(4, "resources/list", { cursor: "-1" }),
			request(5, "resources/list"),
			request(8, "tools/call", {
				name: "create_task",
				arguments: {
					scope: "a",
					scopeRevision: resolveScope(await scopes(root), "a").revision,
					title: "Forbidden",
					confirm: true,
				},
				_meta: { ...metadata, "io.modelcontextprotocol/protocolVersion": "2025-03-26" },
			}),
		],
		5,
		["--allow-task-management", "--allow-write", "a"],
	);
	expect(frames.map((m) => m.id)).toEqual([1, 3, 4, 5, 8]);
	expect(frames[0].error.data.supported).toEqual(["2026-07-28"]);
	expect(frames[1].result.tools.some((t: { name: string }) => t.name === "manage_task")).toBe(true);
	expect(frames[2].error.code).toBe(-32602);
	expect(frames[3].result.resources.length).toBe(3);
	expect(frames[0].error.code).toBe(-32022);
	expect(frames[4].error.code).toBe(-32022);
	expect(await new Core(join(root, "repo-a")).loadWorkingCopyTasks()).toHaveLength(0);
});
it("serializes settings writes based on the same configuration and cancels while waiting for ownership", async () => {
	await createExternal(root, "Office", [{ id: "a", source: a }]);
	const scope = resolveScope(await scopes(root), "a");
	const core = new Core(scope.path);
	const config = await core.fs.loadConfig();
	if (!config) throw new Error("Missing config");
	const attempts = await Promise.allSettled(
		["one", "two"].map((projectName) => core.fs.saveConfig({ ...config, projectName })),
	);
	expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect(attempts.filter((r) => r.status === "rejected")).toHaveLength(1);
	const service = await openTools(root, "a", ["a"]);
	const control = new AbortController();
	const revision = resolveScope(await scopes(root), "a").revision;
	let release!: () => void;
	let acquired!: () => void;
	const wait = new Promise<void>((resolve) => {
		release = resolve;
	});
	const ready = new Promise<void>((resolve) => {
		acquired = resolve;
	});
	const owner = withScopeLocks(root, ["a"], async () => {
		acquired();
		await wait;
	});
	await ready;
	try {
		const op = service.call(
			"create_task",
			{ scope: "a", scopeRevision: revision, title: "Cancelled", confirm: true },
			control.signal,
		);
		await Bun.sleep(100);
		control.abort();
		await expect(op).rejects.toThrow();
	} finally {
		release();
		await owner;
	}
	expect(await core.loadWorkingCopyTasks()).toHaveLength(0);
});

it("refuses nested external roots and hard-linked cross-owner data", async () => {
	await createExternal(root, "Office", [
		{ source: a, id: "a" },
		{ source: b, id: "b" },
	]);
	await expect(createExternal(join(root, "nested"), "Nested", [])).rejects.toThrow("existing workspaces");
	const core = new Core(join(root, "repo-a"));
	const created = await core.createTaskFromInput({ title: "Do not share" }, false);
	if (!created.filePath) throw new Error("No task path");
	await link(created.filePath, join(root, "repo-b/devkit/tasks/task-1 - Shared.md"));
	const service = await openTools(root, ".", []);
	await expect(service.call("records", { scope: "b" }, new AbortController().signal)).rejects.toThrow("unavailable");
});

it("keeps cancelled handlers admitted until settlement and shuts down through the SDK", async () => {
	await createExternal(root, "Team", []);
	const service = await openTools(root, ".", []);
	const stdin = new PassThrough();
	const stdout = new PassThrough();
	const frames: { id: number; error?: { code: number } }[] = [];
	stdout.on("data", (chunk) => frames.push(JSON.parse(chunk.toString())));
	const send = (message: unknown) => stdin.write(JSON.stringify(message) + "\n");
	const drain = () => new Promise<void>((resolve) => setImmediate(resolve));
	const signals: AbortSignal[] = [];
	const gate = Promise.withResolvers<void>();
	service.call = async (_name, _args, signal) => {
		signals.push(signal);
		await gate.promise;
		throw new Error("late failure");
	};
	const handle = await serveMcp(service, "1.1.0", stdin, stdout);
	try {
		for (let id = 1; id <= 64; id++) send(request(id, "tools/call", { name: "scopes", arguments: {} }));
		await drain();
		expect(signals).toHaveLength(64);
		for (let id = 1; id <= 64; id++)
			send({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: id } });
		await drain();
		expect(signals.every((signal) => signal.aborted)).toBe(true);
		send(request(1, "tools/call", { name: "scopes" }));
		send(request(65, "tools/call", { name: "scopes" }));
		await drain();
		expect(signals).toHaveLength(64);
		expect(frames.map((f) => [f.id, f.error?.code])).toEqual([
			[1, -32600],
			[65, -32000],
		]);
		gate.resolve();
		await drain();
		expect(frames).toHaveLength(2);
		send(request(1, "resources/list", { cursor: "-1" }));
		await drain();
		expect(frames.at(-1)?.error?.code).toBe(-32602);
		send(request(1, "resources/templates/list"));
		await drain();
		expect(frames.at(-1)).toMatchObject({ id: 1, result: { resourceTemplates: [] } });
		const last = Promise.withResolvers<void>();
		service.call = async (_name, _args, signal) => {
			signals.push(signal);
			await last.promise;
			return { scopes: [], nextOffset: undefined };
		};
		send(request(1, "tools/call", { name: "scopes" }));
		await drain();
		expect(signals).toHaveLength(65);
		await handle.close();
		expect(signals.at(-1)?.aborted).toBe(true);
		last.resolve();
		await drain();
		expect(frames).toHaveLength(4);
	} finally {
		gate.resolve();
		await handle.close();
		stdin.destroy();
		stdout.destroy();
	}
});

it("projects live MCP grants into hierarchy, resources and capabilities after a child is invalidated", async () => {
	await createExternal(
		root,
		"Office",
		[
			{ id: "a", source: a },
			{ id: "b", source: b },
		],
		"Group",
	);
	const group = (await scopes(root)).find((s) => s.kind === "project");
	if (!group) throw new Error("Missing group");
	const service = await openTools(root, group.id, ["a"], true);
	const signal = new AbortController().signal;
	expect((await service.listTools()).some((tool) => tool.name === "manage_task")).toBe(true);
	const original = await service.call("resolve_scope", { scope: "a" }, signal);
	expect(original).toMatchObject({ capabilities: { write: true, manageTasks: true } });
	await renameScope(root, "a", "Rebound");
	expect((await service.listTools()).every((tool) => tool.annotations.readOnlyHint)).toBe(true);
	const view = await service.call("scopes", {}, signal);
	expect(view).toMatchObject({
		scopes: [
			{ id: group.id, children: ["b"] },
			{ id: "b", parentId: group.id, capabilities: { write: false, manageTasks: false } },
		],
	});
	expect(await service.call("resolve_scope", { scope: group.id }, signal)).toMatchObject({ children: ["b"] });
	expect((await service.resources()).map((r) => r.scope)).toEqual([group.id, "b"]);
	await expect(service.readResource("devkit://records/scope/a", signal)).rejects.toThrow("Unknown resource");
	expect(await service.readResource("devkit://records/scope/b", signal)).toMatchObject({
		scope: "b",
		result: [{ owner: "b" }],
	});
	await expect(service.call("resolve_scope", { scope: "a" }, signal)).rejects.toThrow("unavailable");
	await expect(
		service.call(
			"create_task",
			{ scope: "a", scopeRevision: resolveScope(await scopes(root), "a").revision, title: "Denied", confirm: true },
			signal,
		),
	).rejects.toThrow();
	expect(await new Core(join(group.path, "repo-a")).loadWorkingCopyTasks()).toHaveLength(0);
});

it("requires explicit Dashboard revisions before every existing workspace change", async () => {
	await createExternal(root, "Office", [{ id: "a", source: a }]);
	const access = { storage: base, sources: base };
	const { revision } = await managementOptions(access, root);
	const before = async () =>
		Promise.all(
			[".devkit-workspace.json", "devkit/config.yml", "repo-a/devkit/config.yml"].map((file) =>
				readFile(join(root, file), "utf8"),
			),
		);
	const saved = await before();
	const actions: SetupInput["action"][] = [
		"register",
		"import",
		"relocate",
		"detach",
		"restore",
		"project",
		"organization",
		"rename",
		"move",
	];
	for (const action of actions) {
		const input: SetupInput = {
			mode: "open",
			folder: "store",
			name: "Changed",
			action,
			projects: [{ source: b }],
			consent: true,
			key: "a",
			members: ["a"],
			parent: ".",
		};
		for (const value of [undefined, " ", "invalid", "000000000000"]) {
			await expect(configureWorkspace(access, { ...input, revision: value })).rejects.toThrow(
				value?.length === 12 ? "changed" : "revision",
			);
		}
	}
	expect(await before()).toEqual(saved);
	expect((await managementOptions(access, root)).revision).toBe(revision);
	expect((await readdir(root)).filter((name) => name.startsWith("repo-")).map((name) => name.slice(5))).toEqual(["a"]);
});

it("rechecks the displayed workspace after an owner edit while detach waits", async () => {
	await createExternal(root, "Office", [{ id: "a", source: a }]);
	const access = { storage: base, sources: base };
	const { revision } = await managementOptions(access, root);
	const ready = Promise.withResolvers<void>();
	const edit = Promise.withResolvers<void>();
	const held = withScopeLocks(root, ["a"], async () => {
		ready.resolve();
		await edit.promise;
		const core = new Core(join(root, "repo-a"));
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing config");
		await core.fs.saveConfig({ ...config, projectName: "Concurrent" });
	});
	await ready.promise;
	const file = join(root, "devkit/config.yml");
	const original = await readFile(file, "utf8");
	const operation = configureWorkspace(access, {
		mode: "open",
		folder: "store",
		name: "",
		projects: [],
		action: "detach",
		key: "a",
		consent: true,
		revision,
	});
	try {
		// Wait until detach holds the root lock and must wait for owner a.
		const deadline = performance.now() + 3000;
		while (!(await isFileLockHeld(join(root, ".scope-..lock")))) {
			if (performance.now() > deadline) throw new Error("Detach did not acquire the root lock.");
			await new Promise<void>((resolve) => setImmediate(resolve));
		}
	} finally {
		edit.resolve();
		await held;
	}
	await expect(operation).rejects.toThrow("changed");
	expect(await readFile(file, "utf8")).toBe(original);
	expect((await managementOptions(access, root)).members[0]?.name).toBe("Concurrent");
});

it("does not authorize replacement record directories under unchanged owner names", async () => {
	await createExternal(root, "Team", [
		{ id: "a", name: "Same", source: a },
		{ id: "b", name: "Same", source: b },
	]);
	const access = { storage: base, sources: base };
	const { revision } = await managementOptions(access, root);
	const service = await openTools(root, ".", ["a"]);
	const signal = new AbortController().signal;
	const first = join(root, "repo-a/devkit");
	const second = join(root, "repo-b/devkit");
	await rename(first, join(base, "swap"));
	await rename(second, first);
	await rename(join(base, "swap"), second);
	const before = await readFile(join(first, "config.yml"), "utf8");
	await expect(service.call("records", { scope: "a" }, signal)).rejects.toThrow("unavailable");
	await expect(
		configureWorkspace(access, {
			mode: "open",
			folder: "store",
			name: "Changed",
			action: "rename",
			key: "a",
			revision,
			consent: true,
			projects: [],
		}),
	).rejects.toThrow("changed");
	expect(await readFile(join(first, "config.yml"), "utf8")).toBe(before);
});

it("refuses a checkout replaced during registration before publishing the binding", async () => {
	await createExternal(root, "Team", []);
	const before = await readFile(join(root, "devkit/config.yml"), "utf8");
	await expect(
		registerProject(root, { id: "a", source: a }, async () => {
			await rename(a, join(base, "prior"));
			await rename(b, a);
		}),
	).rejects.toThrow("changed");
	expect((await readdir(root)).filter((name) => name.startsWith("repo-")).map((name) => name.slice(5))).toEqual([]);
	expect(await readFile(join(root, "devkit/config.yml"), "utf8")).toBe(before);
});

it("keeps failed aggregate reads pending until the started owners settle", async () => {
	const release = Promise.withResolvers<void>();
	const ready = Promise.withResolvers<void>();
	let settled = false;
	const result = mapWorkspaceProjects([0, 1], async (id) => {
		if (id === 0) throw new Error("owner failed");
		ready.resolve();
		await release.promise;
	}).catch((error: Error) => {
		settled = true;
		return error.message;
	});
	await ready.promise;
	await new Promise<void>((resolve) => setImmediate(resolve));
	try {
		expect(settled).toBe(false);
	} finally {
		release.resolve();
	}
	expect(await result).toBe("owner failed");
});
