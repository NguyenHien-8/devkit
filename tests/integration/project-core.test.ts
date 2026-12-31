import { afterEach, beforeEach, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Core } from "../../src/app/devkit.ts";
import { openTools } from "../../src/app/mcp/tools.ts";
import { scopeMap } from "../../src/features/architecture/services/scope-map.ts";
import {
	changeRegistration,
	createExternal,
	createGroup,
	discoverAndRegister,
	moveMember,
	renameScope,
	withScopeLocks,
} from "../../src/features/workspaces/services/external.ts";
import { resolveScope, scopes, subtree } from "../../src/features/workspaces/services/scopes.ts";
import { findDevKitContext } from "../../src/infrastructure/storage/find-devkit-root.ts";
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
		{ cwd: join(root, "projects", "web"), stdout: "pipe", stderr: "pipe" },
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
	await expect(findDevKitContext(human.fs.rootDir)).rejects.toThrow("Detached");
	expect(() => resolveScope(detached, undefined, human.fs.rootDir)).toThrow();
	await changeRegistration(root, "a", "restore");
	await expect(call("a")).rejects.toThrow("unavailable");
	expect(await call("b")).toHaveProperty("task");
});

it("negotiates MCP over stdio and returns scoped resources, search and structured denials", async () => {
	await createExternal(root, "Office", [{ source: a, id: "front" }]);
	const request = (id: number, method: string, params: object = {}) => ({ jsonrpc: "2.0", id, method, params });
	const messages = [
		request(1, "initialize", {
			protocolVersion: "2025-06-18",
			capabilities: {},
			clientInfo: { name: "test", version: "1" },
		}),
		{ jsonrpc: "2.0", method: "notifications/initialized" },
		request(2, "tools/list"),
		request(3, "resources/read", { uri: "devkit://workspace/scopes" }),
		request(4, "tools/call", { name: "search", arguments: { scope: "front", query: "test" } }),
		request(5, "tools/call", { name: "records", arguments: { scope: "../outside" } }),
		request(6, "tools/call", { name: "records", arguments: { scope: "front", path: a } }),
		request(7, "resources/read", { uri: "devkit://records/scope/front" }),
	];
	const proc = Bun.spawn([process.execPath, getTestCliPath(), "--workspace-root", root, "mcp"], {
		cwd: base,
		stdin: "pipe",
		stdout: "pipe",
		stderr: "pipe",
	});
	proc.stdin.write(messages.map((m) => JSON.stringify(m)).join("\n") + "\n");
	proc.stdin.end();
	const [output, error, exit] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	expect(error).toBe("");
	expect(exit).toBe(0);
	expect(output).not.toContain(JSON.stringify(base).slice(1, -1));
	const replies = output
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line))
		.sort((l, r) => l.id - r.id);
	expect(replies[0].result.protocolVersion).toBe("2025-06-18");
	expect(
		replies[1].result.tools.every((tool: { annotations: { readOnlyHint: boolean } }) => tool.annotations.readOnlyHint),
	).toBe(true);
	expect(JSON.parse(replies[2].result.contents[0].text).scopes[1].id).toBe("front");
	expect(replies[3].result.structuredContent.result[0].owner).toBe("front");
	expect(replies[4].error.code).toBe(-32002);
	expect(replies[5].error.code).toBe(-32602);
	expect(JSON.parse(replies[6].result.contents[0].text).result[0].owner).toBe("front");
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
	await writeFile(join(root, "projects/a/devkit/config.yml"), "broken");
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
