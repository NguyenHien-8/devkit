import { afterEach, beforeEach, expect, it } from "bun:test";
import { cp, link, mkdir, readdir, readFile, rename, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import {
	directoryIdentity,
	layoutJournal,
	ownerPath,
	registry,
	workspaceMarker,
} from "../../shared/external-storage.ts";
import { Core } from "../../src/app/devkit.ts";
import { openTools } from "../../src/app/mcp/tools.ts";
import { hash } from "../../src/features/continuity/domain/checkpoint.ts";
import { context } from "../../src/features/continuity/services/context.ts";
import { continuity, type Options, openContinuitySession } from "../../src/features/continuity/services/continuity.ts";
import { migrateCheckpoints } from "../../src/features/continuity/services/migrate.ts";
import { inspectPlan, mutatePlan } from "../../src/features/planning/services/planning.ts";
import { changeRegistration, createExternal, createGroup } from "../../src/features/workspaces/services/external.ts";
import { migrateLayout, recoverLayout } from "../../src/infrastructure/storage/layout.ts";
import { inventory } from "../../src/infrastructure/storage/storage-transfer.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "../support/test-utils.ts";

let base: string;
let root: string;
let store: string;
let task: string;
let core: Core;
const initial = {
	scope: "Only the parser",
	objective: "Validate input",
	completed: "Inspect fixtures",
	next: "Test an empty file",
};
const options = () => ({ agent: "codex", store });
const call = (action: Parameters<typeof continuity>[1], o: Partial<Options> = {}) =>
	continuity(core, action, task, { ...options(), ...o });
async function save(o: Partial<Options> = {}) {
	const result = await call("save", { ...initial, ...o });
	if (!("id" in result) || typeof result.id !== "string") throw new Error("No ID");
	return result.id;
}
const cli = (...args: string[]) =>
	$`bun ${getTestCliPath()} continuity ${args} --agent codex --store ${store} --json`.cwd(root).quiet().nothrow();
beforeEach(async () => {
	base = await createTestDirOutsideRepository("continuity");
	root = join(base, "repo");
	store = join(base, "checkpoints");
	await mkdir(root);
	core = new Core(root, { enableWatchers: false });
	await initializeFilesystemTestProject(core, "Sample");
	task = (
		await core.createTaskFromInput({ title: "Private title", acceptanceCriteria: [{ text: "Check empty" }] }, false)
	).task.id;
});
afterEach(() => safeCleanup(base));

it("shares one portable quality execution with a linked specification and fresh Continuity process", async () => {
	const spec = await mutatePlan(core, "specification", "create", undefined, {
		title: "Math",
		requirements: "Return one",
		acceptance: "one",
	});
	task = (
		await core.createTaskFromInput(
			{
				title: "Compute",
				specification: spec.id,
				references: ["quality-profile:gate"],
				acceptanceCriteria: [{ text: "Returns one" }],
			},
			false,
		)
	).task.id;
	await writeFile(
		join(root, "devkit/quality.json"),
		JSON.stringify({
			profiles: {
				gate: {
					checks: [
						{ id: "unit", capabilities: ["test"], criteria: [1], file: "one.test.ts" },
						{ id: "optional", required: false, capabilities: ["type-check"] },
					],
				},
			},
		}),
	);
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { "check:types": "bun --version" } }));
	await writeFile(join(root, "one.test.ts"), 'import {test,expect} from "bun:test";test("one",()=>expect(1).toBe(1));');
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const expected = await save();
	expect(await call("resume")).toMatchObject({ unresolved: ["quality"], ready: false });
	const child = (...args: string[]) =>
		$`bun ${getTestCliPath()} ${args} --json`
			.cwd(root)
			.env({ ...process.env, DEVKIT_TEST_CLI_BUNDLE: undefined, HOME: base, USERPROFILE: base })
			.quiet();
	const checkpoint = ["--agent", "codex", "--store", store];
	const run = await child(
		"continuity",
		"run",
		task,
		...checkpoint,
		"--check",
		"quality",
		"--allow-execution",
		"--expected",
		expected,
	);
	expect(run.json()).toMatchObject({ outcome: "passed" });
	// Independent readers should agree on the same published receipt, including when opened concurrently.
	const [resumeResult, statusResult, linkedResult] = await Promise.all([
		child("continuity", "resume", task, ...checkpoint),
		child("quality", "status", "--task", task),
		child("specification", "view", spec.id),
	]);
	const fresh = resumeResult.json();
	expect(fresh).toMatchObject({ ready: true, verified: true, unchecked: { ac: [1] }, quality: { verdict: "passed" } });
	const status = statusResult.json();
	expect(status).toMatchObject({
		executed: 0,
		reused: 1,
		checks: [
			{ reference: fresh.quality.references[0], gates: [{ criteria: [1] }] },
			{ status: "stale", reason: "review-required" },
		],
	});
	const linked = linkedResult.json();
	expect(linked).toMatchObject({
		evidence: "missing",
		tasks: [{ id: task, quality: { references: fresh.quality.references } }],
	});
	await mutatePlan(core, "specification", "edit", spec.id, { revision: spec.revision, requirements: "Two" });
	const changed = (await child("continuity", "resume", task, ...checkpoint)).json();
	expect(changed).toMatchObject({ ready: false, quality: { verdict: "blocked" } });
});

it("assesses an appended local review against the original inputs without granting new execution reuse", async () => {
	const spec = await mutatePlan(core, "specification", "create", undefined, {
		title: "Local",
		acceptance: "Check",
		requirements: "Initial",
	});
	const id = (
		await core.createTaskFromInput(
			{ title: "Finish", specification: spec.id, status: "Done", references: ["quality-profile:gate"] },
			false,
		)
	).task.id;
	await writeFile(
		join(root, "devkit/quality.json"),
		JSON.stringify({ profiles: { gate: { checks: [{ id: "unit", capabilities: ["test"], file: "a.test.ts" }] } } }),
	);
	await writeFile(
		join(root, "a.test.ts"),
		'import {test,expect} from "bun:test";test("ok",()=>expect(true).toBe(true));',
	);
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	const invoke = (...args: string[]) =>
		$`bun ${getTestCliPath()} ${args} --json`
			.cwd(root)
			.env({ ...process.env, DEVKIT_TEST_CLI_BUNDLE: undefined, HOME: base, USERPROFILE: base })
			.quiet();
	expect((await invoke("quality", "run", "--task", id, "--allow-execution")).json().verdict).toBe("passed");
	const view = async () => (await invoke("specification", "view", spec.id)).json();
	const before = await view();
	await invoke(
		"specification",
		"verify",
		spec.id,
		"--revision",
		spec.revision,
		"--basis",
		before.basis,
		"--evidence",
		"Reviewed",
	);
	const [reviewed, current] = await Promise.all([view(), invoke("quality", "status", "--task", id).nothrow()]);
	expect(reviewed).toMatchObject({ evidence: "verified", tasks: [{ quality: { historical: true } }] });
	expect(current.json().verdict).toBe("blocked");
	await writeFile(join(root, "a.test.ts"), "throw Error();");
	expect((await view()).evidence).toBe("stale");
});
it("keeps reviewed specification claims current in external storage until Task requirements change", async () => {
	const ws = join(base, "records");
	await writeFile(join(root, "flag.ts"), "export const flag=true;\n");
	await writeFile(
		join(root, "a.test.ts"),
		'import {test,expect} from "bun:test";import {flag} from "./flag";test("ok",()=>expect(flag).toBe(true));',
	);
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false commit -qm initial`.cwd(root).quiet();
	await createExternal(ws, "External", [{ id: "a", source: root }]);
	const owner = new Core(ownerPath(ws, "a"), { enableWatchers: false });
	const spec = await mutatePlan(owner, "specification", "create", undefined, {
		title: "Agreement",
		acceptance: "Check one",
		requirements: "One",
	});
	const id = (
		await owner.createTaskFromInput(
			{ title: "Check", status: "Done", specification: spec.id, references: ["quality-profile:gate"] },
			false,
		)
	).task.id;
	await writeFile(
		join(owner.fs.devkitDir, "quality.json"),
		JSON.stringify({
			policies: { measured: { requiredSources: ["flag.ts"], completeReports: true } },
			profiles: {
				gate: { policy: "measured", checks: [{ id: "unit", capabilities: ["test", "coverage"], file: "a.test.ts" }] },
			},
		}),
	);
	const bundle = process.env.DEVKIT_TEST_CLI_BUNDLE;
	try {
		delete process.env.DEVKIT_TEST_CLI_BUNDLE;
		const first = (await continuity(owner, "save", id, { ...options(), ...initial })) as { id: string };
		expect(
			await continuity(owner, "run", id, { ...options(), expected: first.id, allowExecution: true, check: "quality" }),
		).toMatchObject({ outcome: "passed" });
		const pending = await inspectPlan(owner, "specification", spec.id);
		if (!("basis" in pending)) throw Error("Missing reviewed basis");
		expect(pending.issues).toEqual([]);
		await mutatePlan(owner, "specification", "verify", spec.id, {
			basis: pending.basis,
			revision: spec.revision,
			evidence: "Reviewed unit result",
		});
		expect(await continuity(owner, "resume", id, options())).toMatchObject({
			planning: { evidence: "verified" },
			quality: { verdict: "passed" },
			drift: ["planning"],
		});
		await owner.updateTaskFromInput(id, { title: "Different requirement" }, false);
		expect(await inspectPlan(owner, "specification", spec.id)).toMatchObject({
			evidence: "stale",
			tasks: [{ quality: { verdict: "blocked" } }],
		});
	} finally {
		if (bundle !== undefined) process.env.DEVKIT_TEST_CLI_BUNDLE = bundle;
	}
});

it("discovers missing checkpoints and starts once without copying Task content", async () => {
	await core.updateTaskFromInput(task, { status: "In Progress" }, false);
	expect(await call("discover")).toMatchObject({ items: [{ task, state: "uncheckpointed" }] });
	await expect(call("bootstrap")).rejects.toThrow("start");
	await expect(call("resume")).rejects.toThrow("storage");
	expect(await readdir(base)).not.toContain("checkpoints");
	const started = await cli("start", task, "--next", "Check fixtures");
	expect(started.exitCode).toBe(0);
	const first = started.json();
	expect(first).toMatchObject({ task, created: true, progress: { next: "Check fixtures" } });
	const before = await readdir(store, { recursive: true });
	const again = await cli("start", task, "--next", "Overwrite");
	expect(again.json()).toMatchObject({ id: first.id, created: false, progress: { next: "Check fixtures" } });
	expect(again.stdout.toString()).not.toContain("Private title");
	expect(await readdir(store, { recursive: true })).toEqual(before);
	const other = (await core.createTaskFromInput({ title: "Other", status: "In Progress" }, false)).task.id;
	await expect(call("bootstrap")).rejects.toThrow("unique");
	expect(await call("resume")).toMatchObject({ task, id: first.id });
	expect(await call("discover", { agent: "other" })).toMatchObject({
		items: expect.arrayContaining([
			{ task: other, state: "uncheckpointed" },
			{ task, state: "uncheckpointed" },
		]),
	});
});

const claimCli = (...args: string[]) =>
	$`bun ${getTestCliPath()} ${args}`
		.cwd(root)
		.env({ ...process.env, HOME: base, USERPROFILE: base })
		.quiet()
		.nothrow();
it("leaves invalid checkpoint claims unchanged", async () => {
	const original = await core.fs.loadTask(task);
	expect((await claimCli("task", "edit", task, "-s", "Done", "--checkpoint", "codex")).exitCode).toBe(1);
	expect((await claimCli("task", "edit", task, "-s", "In Progress", "--checkpoint", "../x")).exitCode).toBe(1);
	expect(await core.fs.loadTask(task)).toEqual(original);
});

it("checkpoints an explicit agent claim across CLI processes", async () => {
	const claim = ["-s", "In Progress", "--checkpoint", "codex"];
	const edited = await claimCli("task", "edit", task, ...claim);
	expect(edited.exitCode).toBe(0);
	const resumed = await claimCli("continuity", "bootstrap", "--agent", "codex", "--json");
	expect(resumed.json()).toMatchObject({ task, recovery: "ready" });
	expect(edited.stdout.toString()).toContain(resumed.json().id);
	const created = await claimCli("task", "create", "New work", ...claim);
	expect(created.exitCode).toBe(0);
	expect((await claimCli("continuity", "discover", "--agent", "codex", "--json")).json().items).toHaveLength(2);
});

it("keeps sealed history visible when a Task reopens and prevents accidental claims", async () => {
	await core.updateTaskFromInput(task, { status: "Done", checkAcceptanceCriteria: [1] }, false);
	const scope = { ...options(), store: join(base, ".devkit-continuity") };
	const first = await continuity(core, "save", task, { ...scope, ...initial });
	if (!("id" in first) || typeof first.id !== "string") throw new Error("Missing checkpoint");
	const review = await continuity(core, "review", task, { ...scope, expected: first.id, review: "Done" });
	if (!("id" in review) || typeof review.id !== "string") throw new Error("Missing review");
	await continuity(core, "close", task, { ...scope, expected: review.id, confirmAcceptance: true });
	const claim = await claimCli("task", "edit", task, "-s", "In Progress", "--checkpoint", "codex");
	expect(claim.exitCode).toBe(1);
	expect(claim.stderr.toString()).toContain("Checkpoint closed");
	expect((await core.fs.loadTask(task))?.status).toBe("Done");
	await core.updateTaskFromInput(task, { status: "In Progress" }, false);
	expect(await continuity(core, "discover", undefined, scope)).toMatchObject({ items: [{ task, state: "reopened" }] });
	await expect(continuity(core, "bootstrap", undefined, scope)).rejects.toThrow("reopened");
});

it("recovers linked planning across processes and signals requirement drift without copying private prose", async () => {
	const road = await mutatePlan(core, "roadmap", "create", undefined, { title: "Private goal", goal: "Offline" });
	const m = await core.createMilestone("Outcome", undefined, undefined, undefined, { roadmap: road.id });
	const decision = await core.createDecisionFromInput({ title: "Offline mode", status: "accepted" });
	const spec = await mutatePlan(core, "specification", "create", undefined, {
		title: "Secret scope",
		references: [decision.id],
		acceptance: "Observable behavior",
		parent: m.id,
		requirements: "Sensitive details",
	});
	await core.updateTaskFromInput(task, { specification: spec.id }, false);
	const id = await save();
	const fresh = await cli("resume", task);
	expect(fresh.json()).toMatchObject({
		id,
		planning: { specification: spec.id, milestone: m.id, roadmap: road.id, revision: spec.revision },
		drift: [],
	});
	expect(fresh.stdout.toString()).not.toContain("Sensitive details");
	const context = fresh.json().planning;
	expect(context.references).toEqual(spec.references);
	expect(fresh.json().unchecked.ac).toEqual([1]);
	const view = async (kind: string, ref: string) =>
		(await $`bun ${getTestCliPath()} ${kind} view ${ref} --json`.cwd(root).quiet()).json();
	expect((await view("roadmap", context.links.roadmap)).record.goal).toBe("Offline");
	expect((await view("specification", context.links.specification)).record.acceptance).toBe("Observable behavior");
	expect((await view("decision", decision.id)).decision.title).toBe("Offline mode");
	const edited = await mutatePlan(core, "specification", "edit", spec.id, {
		revision: spec.revision,
		requirements: "Human update",
	});
	const changed = (await cli("resume", task)).json();
	expect(changed.drift).toContain("planning");
	expect(changed.planning.revision).toBe(edited.revision);
	expect(changed.ready).toBe(false);
	await save({ expected: id, acceptDrift: true });
	expect((await cli("resume", task)).json().drift).toEqual([]);
});
it("hands off through CLI bootstrap across processes without copying records or writing on resume", async () => {
	const result = await cli(
		"save",
		task,
		"--scope",
		initial.scope,
		"--objective",
		initial.objective,
		"--next",
		initial.next,
	);
	expect(result.exitCode).toBe(0);
	const id = result.json().id;
	expect((await cli("bind", task, "--session", "work", "--expected", id)).exitCode).toBe(0);
	const before = await readdir(store, { recursive: true });
	const fresh = await cli("bootstrap", "--session", "work");
	expect(fresh.json()).toMatchObject({ id, task, progress: { next: initial.next }, unchecked: { ac: [1] } });
	expect(fresh.stdout.toString()).not.toContain("Private title");
	expect(await readdir(store, { recursive: true })).toEqual(before);
	expect((await cli("export", task, "--expected", id)).exitCode).toBe(1);
	const exported = await cli("export", task, "--expected", id, "--confirm-export");
	expect(exported.json().handoff.progress.next).toBe(initial.next);
	expect(await call("resume", { handoff: exported.json().sha256 })).toMatchObject({ id });
	await expect(call("resume", { handoff: "a".repeat(64) })).rejects.toThrow("Handoff");
	expect(exported.stdout.toString()).not.toContain("Private title");
	expect(exported.stdout.toString()).not.toContain("repo");
});

it("serializes competing writers and recovers an immutable previous checkpoint only on request", async () => {
	const first = await save();
	const { disk } = await context(core, "codex", store);
	const oldPath = join(disk.folder, first + ".json");
	const original = await readFile(oldPath);
	const results = await Promise.allSettled(["writer one", "writer two"].map((next) => save({ expected: first, next })));
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	const latest = disk.load(task);
	if (!latest) throw new Error("Missing snapshot");
	expect(latest.id).not.toBe(first);
	expect(await readFile(oldPath)).toEqual(original);
	await writeFile(join(disk.folder, latest.id + ".json"), "{}");
	await expect(call("resume")).rejects.toThrow("integrity");
	expect(await call("resume", { recoverPrevious: true })).toMatchObject({ id: first, ready: false, previous: true });
	const recovered = await save({ expected: first, recoverPrevious: true, next: "Review damaged publication" });
	expect(await call("resume")).toMatchObject({ id: recovered, progress: { next: "Review damaged publication" } });
	await expect(save({ expected: first })).rejects.toThrow("expected");
});
it("commits both checkpoint IDs together and ignores an unpublished successor", async () => {
	const first = await save();
	const second = await save({ expected: first, next: "Second" });
	const { disk } = await snapshot();
	const current = join(disk.folder, disk.taskKey(task) + ".current");
	const published = await readFile(current);
	expect(JSON.parse(published.toString())).toMatchObject({ version: 1, current: second, previous: first });
	const third = await save({ expected: second, next: "Unpublished" });
	expect(disk.load(task, true)?.id).toBe(second);
	// Recreate the disk at the boundary after the immutable write but before the commit.
	await writeFile(current, published);
	expect(disk.load(task)?.id).toBe(second);
	expect(disk.load(task, true)?.id).toBe(first);
	await expect(save({ expected: third })).rejects.toThrow("expected");
	const next = await save({ expected: second, next: "Resumed" });
	expect(disk.load(task)?.id).toBe(next);
	expect(disk.load(task, true)?.id).toBe(second);
});

it("resolves an interrupted legacy pair read-only and upgrades on the next save", async () => {
	const first = await save();
	const second = await save({ expected: first });
	const { disk } = await snapshot();
	const prefix = join(disk.folder, disk.taskKey(task));
	await writeFile(prefix + ".current", second);
	await writeFile(prefix + ".previous", second);
	expect(await call("resume", { recoverPrevious: true })).toMatchObject({ id: first, ready: false });
	expect(await readFile(prefix + ".previous", "utf8")).toBe(second);
	const third = await save({ expected: second });
	expect(disk.load(task)?.id).toBe(third);
	expect(disk.load(task, true)?.id).toBe(second);
	await writeFile(prefix + ".current", first);
	await writeFile(prefix + ".previous", first);
	expect(disk.load(task, true)).toBeUndefined();
});

it("refuses damaged manifests and a previous ID inconsistent with a readable head", async () => {
	const first = await save();
	const second = await save({ expected: first });
	const third = await save({ expected: second });
	const { disk } = await snapshot();
	const current = join(disk.folder, disk.taskKey(task) + ".current");
	const pair = { version: 1, current: third, previous: first };
	for (const checksum of ["0".repeat(64), hash(pair)]) {
		await writeFile(current, JSON.stringify({ ...pair, checksum }));
		await expect(call("resume")).rejects.toThrow("integrity");
		await expect(call("resume", { recoverPrevious: true })).rejects.toThrow("integrity");
		await expect(save({ expected: first, recoverPrevious: true })).rejects.toThrow("integrity");
	}
});

it("does not treat a retired backup as current recovery evidence after losing a manifest", async () => {
	const first = await save();
	const second = await save({ expected: first });
	const { disk } = await snapshot();
	const prefix = join(disk.folder, disk.taskKey(task));
	await writeFile(prefix + ".current", "damaged");
	await writeFile(prefix + ".previous", first);
	expect(disk.load(task, true)?.id).toBe(first);
	await writeFile(prefix + ".current", second);
	const third = await save({ expected: second });
	await save({ expected: third });
	await rm(prefix + ".current");
	await expect(call("resume", { recoverPrevious: true })).rejects.toThrow("integrity");
	await expect(save({ expected: first, recoverPrevious: true })).rejects.toThrow("integrity");
	await rm(prefix + ".previous");
	await expect(save()).rejects.toThrow("integrity");
});

it("rejects damaged or disconnected history before trusting a lone legacy backup", async () => {
	const first = await save();
	const second = await save({ expected: first });
	const { disk, state } = await snapshot();
	const third = await save({ expected: second });
	const prefix = join(disk.folder, disk.taskKey(task));
	await writeFile(prefix + ".previous", first);
	await rm(prefix + ".current");
	const tail = join(disk.folder, third + ".json");
	await writeFile(tail, "{}");
	expect(() => disk.load(task, true)).toThrow("integrity");
	await rm(tail);
	const other = { ...state, parent: null, progress: { ...state.progress, next: "Independent root" } };
	await writeFile(join(disk.folder, hash(other) + ".json"), JSON.stringify(other));
	expect(() => disk.load(task, true)).toThrow("integrity");
});

it("retries an identical interrupted snapshot without overwriting different bytes", async () => {
	const parent = await save();
	const { disk, state } = await snapshot();
	const next = { ...state, parent };
	const id = hash(next);
	const file = join(disk.folder, id + ".json");
	await writeFile(file, "damaged");
	await expect(disk.publish(next, parent)).rejects.toThrow("integrity");
	expect(await readFile(file, "utf8")).toBe("damaged");
	expect(disk.load(task)?.id).toBe(parent);
	await writeFile(file, JSON.stringify(next));
	expect(await disk.publish(next, parent)).toBe(id);
	expect(disk.load(task, true)?.id).toBe(parent);
});

it("rejects traversal, linked storage, hardlinked snapshots, credentials and cross-family reads", async () => {
	await expect(save({ store: join(root, "checkpoints") })).rejects.toThrow();
	await expect(save({ agent: "../a" })).rejects.toThrow();
	await expect(save({ next: "Password=hunter2" })).rejects.toThrow();
	await expect(save({ input: ["../test"] })).rejects.toThrow();
	await symlink(root, store, "junction");
	await expect(save()).rejects.toThrow();
	await rm(store, { recursive: true });
	const id = await save();
	await expect(call("resume", { agent: "another" })).rejects.toThrow("No checkpoint");
	const { disk } = await context(core, "codex", store);
	await link(join(disk.folder, id + ".json"), join(base, "alias"));
	await expect(call("resume")).rejects.toThrow("integrity");
});
it("keeps equal Task IDs private to active external owners and rejects detach", async () => {
	const workspace = join(base, "external");
	const choices = ["left", "right"].map((id) => ({ id, source: join(base, id) }));
	for (const item of choices) await $`git init -q ${item.source}`.quiet();
	await createExternal(workspace, "Office", choices);
	const owner = (id: string) =>
		new Core(join(workspace, "repo-" + id), { workspaceRoot: workspace, enableWatchers: false });
	const left = owner("left");
	const right = owner("right");
	const add = async (c: Core) => (await c.createTaskFromInput({ title: "Private" }, false)).task.id;
	const id = await add(left);
	expect(await add(right)).toBe(id);
	await continuity(left, "save", id, { ...options(), ...initial });
	await expect(continuity(right, "resume", id, options())).rejects.toThrow("No checkpoint");
	await changeRegistration(workspace, "left", "detach");
	await expect(continuity(left, "resume", id, options())).rejects.toThrow();
});

it("refuses stale Tasks, incomplete acceptance and missing required checks", async () => {
	const first = await save({ require: ["unit"] });
	await expect(call("review", { expected: first, review: "Reviewed" })).rejects.toThrow("required");
	await core.updateTaskFromInput(task, { title: "Changed" }, false);
	expect(await call("resume")).toMatchObject({ drift: ["task"], unresolved: ["unit"] });
	await expect(save({ expected: first })).rejects.toThrow("drift");
	const second = await save({ expected: first, acceptDrift: true });
	await expect(call("close", { expected: second, confirmAcceptance: true })).rejects.toThrow();
});
it("records an explicit review and seals only a completed Task without changing its bytes", async () => {
	const initialId = await save();
	await expect(call("close", { expected: initialId, confirmAcceptance: true })).rejects.toThrow();
	const done = await core.updateTaskFromInput(task, { status: "Done", checkAcceptanceCriteria: [1] }, false);
	const saved = await save({ expected: initialId, acceptDrift: true });
	const reviewed = await call("review", { expected: saved, review: "Checked manually" });
	if (!("id" in reviewed) || typeof reviewed.id !== "string" || !done.filePath)
		throw new Error("Missing review or task");
	const before = await readFile(done.filePath);
	await expect(call("close", { expected: reviewed.id })).rejects.toThrow();
	expect(await call("close", { expected: reviewed.id, confirmAcceptance: true })).toMatchObject({ closed: true });
	expect(await readFile(done.filePath)).toEqual(before);
	expect(await call("resume")).toMatchObject({ closed: true, ready: false });
});
it("detects an interrupted operation without executing it or accepting stale success", async () => {
	const id = await save();
	const { disk } = await context(core, "codex", store);
	const saved = disk.load(task);
	if (!saved) throw new Error("No state");
	const pending = await disk.publish(
		{
			...saved.state,
			parent: id,
			checks: [{ name: "unit", check: "test", status: "running", verified: false, portable: false }],
		},
		id,
	);
	expect(await call("resume")).toMatchObject({ operation: "interrupted", ready: false });
	await expect(save({ expected: pending })).rejects.toThrow("confirm-stopped");
	await save({ expected: pending, confirmStopped: true });
	expect(await call("resume")).toMatchObject({ results: [{ status: "interrupted" }], verified: false });
});
it("checks explicit execution, before and after state, Git drift and stale inputs", async () => {
	const file = "unit.test.ts";
	await writeFile(join(root, file), 'import {test,expect} from "bun:test";test("empty",()=>expect(1).toBe(1));');
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c user.name=Test -c user.email=test@example.org commit -qm fixture`.cwd(root).quiet();
	const id = await save({ input: [file], require: ["unit"] });
	const request = { expected: id, name: "unit", check: "test", file } as const;
	await expect(call("run", request)).rejects.toThrow("allow-execution");
	const result = await call("run", { ...request, allowExecution: true });
	expect(result).toMatchObject({ result: { status: "passed", verified: true } });
	expect(await call("resume", { recoverPrevious: true })).toMatchObject({ operation: "historical" });
	expect(await call("resume")).toMatchObject({ ready: true, drift: [] });
	await writeFile(join(root, file), "throw Error()");
	expect(await call("verify")).toMatchObject({
		drift: ["git", "references"],
		verified: false,
		results: [{ status: "stale" }],
	});
	expect((await $`git diff --cached --name-only`.cwd(root).quiet()).text()).toBe("");
});

it("rejects ambiguous task aliases, unsafe handoff fields and stale session changes", async () => {
	const id = await save();
	expect(await call("verify")).toMatchObject({ verified: false });
	for (const value of ["path=/.config/secret", "see (/home/worker/notes)", "ghp_" + "a".repeat(24)])
		await expect(save({ expected: id, next: value })).rejects.toThrow();
	await expect(call("run", { expected: id, check: "test", name: "biome", allowExecution: true })).rejects.toThrow(
		"Reserved",
	);
	await call("bind", { session: "build", expected: id });
	const other = (await core.createTaskFromInput({ title: "Other" }, false)).task;
	const second = await continuity(core, "save", other.id, { ...options(), ...initial });
	if (!("id" in second) || typeof second.id !== "string") throw new Error("No checkpoint");
	await expect(call("bootstrap")).rejects.toThrow("unique");
	expect(await call("bootstrap", { session: "build" })).toMatchObject({ task, id });
	await expect(
		continuity(core, "bind", other.id, { ...options(), expected: second.id, session: "build" }),
	).rejects.toThrow("binding");
	const { disk } = await context(core, "codex", store);
	const next = await save({ expected: id });
	await expect(disk.bind("new", task, id)).rejects.toThrow("changed");
	expect(await call("bootstrap", { session: "build" })).toMatchObject({ task, id: next });
	const record = (await core.loadWorkingCopyTasks()).find((row) => row.id === task);
	if (!record?.filePath) throw new Error("No Task");
	const alias = task.replace("-", "-0");
	await writeFile(
		join(core.fs.tasksDir, alias.toLowerCase() + " - conflicting.md"),
		(await readFile(record.filePath, "utf8")).replace(task, alias),
	);
	expect((await core.fs.listTasks()).map((t) => t.id)).toContain(alias);
	await expect(call("resume")).rejects.toThrow();
});
it("blocks review of unverified or failed checks and persists cancellation without output", async () => {
	const file = "simple.test.ts";
	await writeFile(join(root, file), 'import {test,expect} from "bun:test";test("secret",()=>expect(true).toBe(true));');
	const id = await save();
	const args = { ...options(), check: "test", allowExecution: true, file } as const;
	const run = await continuity(core, "run", task, { ...args, expected: id });
	if (!("id" in run) || typeof run.id !== "string") throw new Error("No result");
	expect(await call("resume")).toMatchObject({ verified: false, ready: false, results: [{ status: "unverified" }] });
	await expect(call("review", { expected: run.id, review: "Cannot promote this" })).rejects.toThrow("required");
	const control = new AbortController();
	control.abort();
	const cancelled = await continuity(core, "run", task, { ...args, expected: run.id }, control.signal);
	expect(cancelled).toMatchObject({ outcome: "cancelled" });
	expect(await call("resume")).toMatchObject({ ready: false, results: [{ status: "cancelled" }] });
});

it("brackets a live build, refuses takeover and never reruns it on resume", async () => {
	const marker = join(root, "started");
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { build: "bun probe.ts" } }));
	await writeFile(join(root, "probe.ts"), 'await Bun.write("started","one"); await Bun.sleep(30000);');
	const expected = await save();
	const control = new AbortController();
	const operation = continuity(
		core,
		"run",
		task,
		{ ...options(), expected, allowExecution: true, check: "build" },
		control.signal,
	);
	try {
		const deadline = Date.now() + 4500;
		while (!(await Bun.file(marker).exists())) {
			if (Date.now() > deadline) throw new Error("Managed build did not start");
			await Bun.sleep(20);
		}
		const pending = await call("resume");
		expect(pending).toMatchObject({ operation: "running", ready: false });
		if (!("id" in pending) || typeof pending.id !== "string") throw new Error("Missing live ID");
		await expect(save({ expected: pending.id, confirmStopped: true })).rejects.toThrow("stopped");
	} finally {
		control.abort();
	}
	expect(await operation).toMatchObject({ outcome: "cancelled" });
	await writeFile(marker, "stopped");
	expect(await call("resume")).toMatchObject({ results: [{ status: "cancelled" }] });
	expect(await readFile(marker, "utf8")).toBe("stopped");
});
it("checks linked repository state only with current explicit access", async () => {
	const workspace = join(base, "external");
	const other = join(base, "other");
	await mkdir(other);
	await $`git init -q`.cwd(other).quiet();
	await $`git -c user.name=Test -c user.email=test@example.org commit --allow-empty -qm initial`.cwd(other).quiet();
	await createExternal(workspace, "Office", [{ id: "other", source: other }]);
	const owner = new Core(workspace, { enableWatchers: false });
	const id = (await owner.createTaskFromInput({ title: "Workspace plan" }, false)).task.id;
	const access = { ...options(), related: ["other"] };
	await continuity(owner, "save", id, { ...access, ...initial });
	expect(await continuity(owner, "resume", id, options())).toMatchObject({ drift: ["related-authorization"] });
	expect(await continuity(owner, "resume", id, access)).toMatchObject({ drift: [] });
	await writeFile(join(other, "changed"), "modified");
	expect(await continuity(owner, "resume", id, access)).toMatchObject({ drift: ["related"] });
});

async function snapshot() {
	const { disk } = await context(core, "codex", store);
	const saved = disk.load(task);
	if (!saved) throw new Error("No state");
	return { disk, ...saved };
}
async function commitFixture() {
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c user.name=Test -c user.email=test@example.org commit -qm fixture`.cwd(root).quiet();
}
const passingTest = 'import { test, expect } from "bun:test"; test("sample",()=>expect(true).toBe(true));';

it("recovers a damaged completion over a stopped running snapshot with explicit confirmation", async () => {
	const id = await save();
	const { disk, state } = await snapshot();
	const running = await disk.publish(
		{
			...state,
			parent: id,
			checks: [{ name: "build", check: "build", status: "running", verified: false, portable: false }],
		},
		id,
	);
	const end = await disk.publish({ ...state, parent: running }, running);
	await writeFile(join(disk.folder, end + ".json"), "bad");
	const recovery = { expected: running, recoverPrevious: true };
	await expect(save(recovery)).rejects.toThrow("confirm-stopped");
	await save({ ...recovery, confirmStopped: true });
	expect(await call("resume")).toMatchObject({ ready: false, results: [{ status: "interrupted" }] });
});

it("cancels and drains a managed child on lock loss and fences overlapping recovery", async () => {
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { build: "bun work.ts" } }));
	await writeFile(join(root, "work.ts"), 'await Bun.write("child.pid",String(process.pid));await Bun.sleep(30000);');
	const expected = await save();
	const { disk } = await snapshot();
	const control = new AbortController();
	const operation = continuity(
		core,
		"run",
		task,
		{ ...options(), expected, check: "build", allowExecution: true },
		control.signal,
	).then(
		() => "unexpected success",
		(error) => error.code,
	);
	try {
		const pidFile = Bun.file(join(root, "child.pid"));
		const start = Date.now();
		while (!(await pidFile.exists()) && Date.now() - start < 4000) await Bun.sleep(20);
		const pid = Number(await pidFile.text());
		if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error("Invalid live child PID");
		const running = disk.load(task)?.id;
		await rm(join(disk.folder, disk.taskKey(task) + ".run.lock"), { recursive: true });
		const takeover = save({ expected: running, confirmStopped: true }).then(
			() => true,
			() => false,
		);
		expect(await operation).toBe("ECOMPROMISED");
		expect(() => process.kill(pid, 0)).toThrow();
		expect(await takeover).toBe(false);
		expect(await call("resume")).toMatchObject({ id: running, operation: "interrupted", ready: false });
	} finally {
		control.abort();
		await operation;
	}
});

it("retires missing pins and optional checks explicitly without discarding required gates or history", async () => {
	await writeFile(join(root, "old.ts"), "before");
	const id = await save({ input: ["old.ts"], require: ["gate"] });
	const { disk, state } = await snapshot();
	const failed = { check: "test", status: "failed", portable: false, verified: false } as const;
	const expected = await disk.publish(
		{
			...state,
			parent: id,
			checks: [
				{ ...failed, name: "old" },
				{ ...failed, name: "gate", file: "old.test.ts" },
			],
		},
		id,
	);
	await rm(join(root, "old.ts"));
	await writeFile(join(root, "new.ts"), "current");
	const args = { expected, acceptDrift: true, retireInput: ["old.ts"], input: ["new.ts"], retireCheck: ["old"] };
	await expect(save(args)).rejects.toThrow("scope-change");
	const authorized = { ...args, scopeChange: "Replaced the obsolete unit fixture" };
	await expect(save({ ...authorized, retireCheck: ["gate"] })).rejects.toThrow("required");
	await expect(save({ ...authorized, retireInput: ["unknown"] })).rejects.toThrow();
	const updated = await save(authorized);
	expect(await call("resume")).toMatchObject({ pinned: ["new.ts"], unresolved: ["gate"], results: [{ name: "gate" }] });
	expect(disk.load(task, true)?.id).toBe(expected);
	await expect(call("review", { expected: updated, review: "No waiver" })).rejects.toThrow();
	await writeFile(join(root, "new.test.ts"), passingTest);
	await commitFixture();
	const next = await save({ expected: updated, acceptDrift: true });
	const selection = { expected: next, name: "gate", check: "test", file: "new.test.ts", allowExecution: true } as const;
	await expect(call("run", selection)).rejects.toThrow();
	await call("run", { ...selection, scopeChange: "Replace test file for the same gate" });
	expect(await call("resume")).toMatchObject({ ready: true, unresolved: [], results: [{ file: "new.test.ts" }] });
});

it("revalidates a portable profile in a fresh CLI without replaying tests and rejects a changed plan", async () => {
	const marker = join(base, "runs");
	const plan = join(base, "selection");
	const file = "one.test.ts";
	await writeFile(
		join(root, file),
		`import {appendFileSync} from "node:fs"; appendFileSync(${JSON.stringify(marker)},"x");` + passingTest,
	);
	await writeFile(join(root, "two.test.ts"), passingTest);
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { "quality:plan:tiny": "bun plan.ts" } }));
	await writeFile(
		join(root, "plan.ts"),
		`console.log(JSON.stringify([{name:"unit", files:[await Bun.file(${JSON.stringify(plan)}).text()]}]))`,
	);
	await writeFile(plan, file);
	await commitFixture();
	const id = await save({ require: ["test"] });
	const run = (expected: string, ...args: string[]) =>
		$`bun ${getTestCliPath()} continuity run ${task} --agent codex --store ${store} --json --check test --profile tiny --expected ${expected} --allow-execution ${args}`
			.cwd(root)
			.env({ ...process.env, DEVKIT_TEST_CLI_BUNDLE: undefined })
			.quiet()
			.nothrow();
	const first = (await run(id)).json();
	expect(first).toMatchObject({ outcome: "passed", result: { verified: true, reusableSelection: true } });
	const reused = (await run(first.id, "--revalidate-profile", "--next", "Check the package")).json();
	expect(reused).toMatchObject({ outcome: "passed", revalidated: true });
	await writeFile(plan, "two.test.ts");
	const stale = await run(reused.id, "--revalidate-profile");
	expect(stale.exitCode).toBe(1);
	expect(stale.json()).toMatchObject({ outcome: "stale", revalidated: false });
	expect(await readFile(marker, "utf8")).toBe("x");
});

it("rechecks the actual ignored profile selection without running discovery or recording secrets", async () => {
	const file = "hidden.test.ts";
	const marker = join(base, "discovery");
	const secret = "TEST_PASSWORD_DO_NOT_PERSIST";
	await writeFile(join(root, ".gitignore"), file + "\nrunner.js\n");
	await writeFile(join(root, "runner.js"), "initial");
	await writeFile(join(root, file), passingTest);
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { "quality:plan:small": "bun plan.ts" } }));
	await writeFile(
		join(root, "plan.ts"),
		'import {appendFileSync} from "node:fs";appendFileSync(' +
			JSON.stringify(marker) +
			',"x");console.log(JSON.stringify(' +
			JSON.stringify([
				{ name: "unit", files: [file], args: ["--isolate"], env: { TEST_PASSWORD: secret, TEST_BINARY: "runner.js" } },
			]) +
			"));",
	);
	await commitFixture();
	const expected = await save({ require: ["test"] });
	const run = await call("run", { check: "test", profile: "small", allowExecution: true, expected });
	expect(run).toMatchObject({ outcome: "passed" });
	const { state } = await snapshot();
	expect(state.checks[0]?.inputs).toMatch(/^[0-9a-f]{64}$/);
	expect(JSON.stringify(state)).not.toContain(secret);
	expect(await call("resume")).toMatchObject({ ready: true, verified: false });
	await expect(
		call("run", {
			check: "test",
			profile: "small",
			allowExecution: true,
			expected: (await snapshot()).id,
			revalidateProfile: true,
		}),
	).rejects.toThrow("No reusable");
	await writeFile(join(root, "runner.js"), "edited");
	expect(await call("resume")).toMatchObject({ drift: [], results: [{ status: "stale" }] });
	await writeFile(join(root, "runner.js"), "initial");
	await writeFile(join(root, file), passingTest + "\n// edited");
	expect(await call("resume")).toMatchObject({ drift: [], results: [{ status: "stale" }], ready: false });
	expect(state.checks[0]).toMatchObject({
		portable: false,
		limitations: expect.arrayContaining(["ignored-paths"]),
		selection: { passes: [{ name: "unit", files: [file] }] },
	});
	expect(await readFile(marker, "utf8")).toBe("x");
});

it("invalidates edits to freeform Task requirements outside progress sections", async () => {
	const file = "gate.test.ts";
	await writeFile(join(root, file), passingTest);
	await commitFixture();
	const expected = await save();
	await call("run", { check: "test", file, expected, allowExecution: true });
	const filePath = (await core.fs.loadTask(task))?.filePath;
	if (!filePath) throw new Error("Missing Task");
	await writeFile(filePath, (await readFile(filePath, "utf8")) + "\n## Constraints\nAlso verify the ARM build.\n");
	expect(await call("resume")).toMatchObject({ drift: ["git", "task"], results: [{ status: "stale" }] });
});

it("keeps a focused check reviewable across notes only but invalidates other source edits", async () => {
	const file = "math.test.ts";
	await writeFile(join(root, file), passingTest);
	await commitFixture();
	const expected = await save({ require: ["test"] });
	await call("run", { check: "test", file, expected, allowExecution: true });
	const { id } = await snapshot();
	await core.updateTaskFromInput(task, { implementationNotes: "Verified fixture" }, false);
	expect(await call("resume")).toMatchObject({
		drift: ["git", "task"],
		verified: false,
		results: [{ status: "review-required" }],
	});
	const current = await save({ expected: id, acceptDrift: true });
	expect(await call("verify")).toMatchObject({
		ready: true,
		verified: false,
		results: [{ status: "review-required" }],
	});
	await expect(call("review", { expected: current, review: "new session" })).rejects.toThrow("same-session");
	await call("review", { expected: current, review: "No Task inputs", sameSession: true });
	await writeFile(join(root, "other.ts"), "changed");
	expect(await call("resume")).toMatchObject({ results: [{ status: "stale" }], verified: false });
});

async function completedBuild() {
	await core.updateTaskFromInput(task, { status: "Done", checkAcceptanceCriteria: [1] }, false);
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { build: "bun probe.ts" } }));
	await writeFile(join(root, "probe.ts"), 'console.log("ok");');
	return save({ require: ["build"] });
}

it("rejects unsafe or missing build outputs without advancing progress", async () => {
	const expected = await completedBuild();
	const args = ["--check", "build", "--allow-execution", "--expected", expected, "--next", "Inspect executable"];
	expect((await cli("run", task, ...args, "--artifact", "../outside")).exitCode).toBe(1);
	expect((await snapshot()).id).toBe(expected);
	const missing = await call("run", {
		expected,
		check: "build",
		artifact: "app.bin",
		allowExecution: true,
		next: "Unsafe",
	});
	expect(missing).toMatchObject({ outcome: "error" });
	expect(await call("resume")).toMatchObject({ progress: { next: initial.next } });
});

it("hands off the successful step and invalidates a changed ignored build output", async () => {
	await completedBuild();
	await writeFile(join(root, "probe.ts"), 'await Bun.write("app.bin","built")');
	// The first build adds the declared ignored path to the checkout inventory.
	await writeFile(join(root, ".gitignore"), "app.bin\n");
	await commitFixture();
	const current = await save({ expected: (await snapshot()).id, acceptDrift: true });
	const result = await call("run", {
		expected: current,
		check: "build",
		artifact: "app.bin",
		allowExecution: true,
		next: "Inspect executable",
	});
	expect(result).toMatchObject({ outcome: "passed" });
	const resumed = await cli("resume", task);
	expect(resumed.json()).toMatchObject({
		progress: { next: "Inspect executable" },
		rerun: ["build"],
		verified: false,
		results: [{ outcome: "passed", artifact: "app.bin", artifactDigest: expect.stringMatching(/^[a-f0-9]{64}$/) }],
	});
	await writeFile(join(root, "app.bin"), "substituted");
	expect(await call("resume")).toMatchObject({ recovery: "stale", results: [{ status: "stale" }] });
});

it("keeps unrelated output drift blocking even when a build artifact is declared", async () => {
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { build: "bun probe.ts" } }));
	await writeFile(
		join(root, "probe.ts"),
		'await Bun.write("app.bin","built"); await Bun.write("unrelated","changed");',
	);
	await writeFile(join(root, ".gitignore"), "app.bin\nunrelated\n");
	await commitFixture();
	const expected = await save();
	expect(
		await call("run", { expected, check: "build", allowExecution: true, artifact: "app.bin", next: "Unsafe" }),
	).toMatchObject({ outcome: "stale" });
	expect(await call("resume")).toMatchObject({ progress: { next: initial.next }, drift: ["git"] });
});

it("blocks same-session claims from a fresh Core at review and close", async () => {
	const expected = await completedBuild();
	expect(await call("run", { expected, check: "build", allowExecution: true })).toMatchObject({ outcome: "passed" });
	const { id } = await snapshot();
	const fresh = new Core(root, { enableWatchers: false });
	const request = { ...options(), expected: id, review: "Checked", sameSession: true, session: "work" };
	await expect(continuity(fresh, "review", task, request)).rejects.toThrow("session");
	expect((await snapshot()).id).toBe(id);
	await call("review", request);
	const reviewed = (await snapshot()).id;
	const seal = { ...request, expected: reviewed, confirmAcceptance: true };
	await expect(continuity(fresh, "close", task, seal)).rejects.toThrow("session");
	expect((await snapshot()).id).toBe(reviewed);
	expect(await call("close", seal)).toMatchObject({ closed: true });
});

it("requires every nonportable check in the current lineage even after a partial rerun", async () => {
	const expected = await completedBuild();
	await call("run", { expected, check: "build", allowExecution: true });
	const other = new Core(root, { enableWatchers: false });
	await continuity(other, "run", task, {
		...options(),
		expected: (await snapshot()).id,
		check: "build",
		name: "extra",
		allowExecution: true,
	});
	const current = (await snapshot()).id;
	expect(await call("resume")).toMatchObject({ ready: false, rerun: ["build", "extra"] });
	expect(await continuity(other, "status", task, options())).toMatchObject({ ready: false, rerun: ["build"] });
	await expect(
		continuity(other, "review", task, { ...options(), expected: current, sameSession: true, review: "Incomplete" }),
	).rejects.toThrow("build");
	await call("run", { expected: current, check: "build", allowExecution: true });
	expect(await call("resume")).toMatchObject({ ready: false, rerun: ["extra"] });
	await call("run", { expected: (await snapshot()).id, check: "build", name: "extra", allowExecution: true });
	expect(await call("resume")).toMatchObject({ ready: true, verified: false, rerun: [] });
});

it("keeps live CLI checks private to one session and refuses replay from another process", async () => {
	const expected = await completedBuild();
	const proc = Bun.spawn(
		["bun", getTestCliPath(), "continuity", "session", task, "--agent", "codex", "--store", store, "--allow-execution"],
		{ cwd: root, stdin: "pipe", stdout: "pipe", stderr: "inherit" },
	);
	const reader = proc.stdout.getReader();
	const send = async (...args: string[]) => {
		proc.stdin.write(`${JSON.stringify(args)}\n`);
		await proc.stdin.flush();
		let row = "";
		while (!row.endsWith("\n")) {
			const { value, done } = await reader.read();
			if (done) throw new Error("Missing session response");
			row += new TextDecoder().decode(value);
		}
		return JSON.parse(row);
	};
	try {
		const run = await send("run", "--expected", expected, "--check", "build", "--allow-execution");
		expect(run.outcome).toBe("passed");
		const replay = await cli("review", task, "--expected", run.id, "--same-session", "--review", "Replay");
		expect(replay.exitCode).toBe(1);
		expect(replay.stderr.toString()).toContain("session");
		expect(await send("status")).toMatchObject({ ready: true, verified: false, rerun: [] });
		const reviewed = await send("review", "--expected", run.id, "--same-session", "--review", "Inspected build");
		expect(await send("close", "--expected", reviewed.id, "--same-session", "--confirm-acceptance")).toMatchObject({
			closed: true,
		});
		expect(await proc.exited).toBe(0);
	} finally {
		proc.stdin.end();
		proc.kill();
		await proc.exited;
	}
});

it("requires explicit session and check authorization and rejects project overrides", async () => {
	const expected = await completedBuild();
	const run = ["run", "--expected", expected, "--check", "build"];
	const allow = "--allow-execution";
	async function rejected(args: string[], ...launch: string[]) {
		const line = JSON.stringify(args);
		const result =
			await $`echo ${line} | bun ${getTestCliPath()} continuity session ${task} --agent codex --store ${store} ${launch}`
				.cwd(root)
				.quiet()
				.nothrow();
		expect(result.exitCode).toBe(1);
		expect((await snapshot()).id).toBe(expected);
		return result.stderr.toString();
	}
	expect(await rejected([...run, allow])).toContain(allow);
	expect(await rejected(run, allow)).toContain(allow);
	expect(await rejected([...run, allow, "--store", join(base, "other")], allow)).toContain("--store");
	await rejected(["session", task], allow);
});

it("rejects a replaced local records directory before a live session can save", async () => {
	const session = await openContinuitySession(core, task, options());
	const data = join(root, "devkit");
	const original = join(base, "original");
	await rename(data, original);
	await cp(original, data, { recursive: true });
	await expect(session("save", initial, new AbortController().signal)).rejects.toThrow("Scope changed");
	expect((await context(core, "codex", store)).disk.load(task)).toBeUndefined();
});

it("does not seal a checkpoint when cancellation arrives during lock acquisition", async () => {
	await core.updateTaskFromInput(task, { status: "Done", checkAcceptanceCriteria: [1] }, false);
	await call("review", { expected: await save(), review: "Reviewed" });
	const { id } = await snapshot();
	const controller = new AbortController();
	const lock = core.fs.withTaskLock.bind(core.fs);
	core.fs.withTaskLock = (record, fn) =>
		lock(record, () => {
			controller.abort(new Error("Stopped"));
			return fn();
		});
	await expect(
		continuity(core, "close", task, { ...options(), expected: id, confirmAcceptance: true }, controller.signal),
	).rejects.toThrow("Stopped");
	expect((await snapshot()).id).toBe(id);
});

async function flatFixture() {
	const ws = join(base, "vault");
	const source = join(base, "checkout");
	await $`git init -q ${source}`.quiet();
	await createExternal(ws, "Desk", [{ source, id: "left" }]);
	const path = join(ws, "repo-left");
	await mkdir(join(ws, "projects"));
	const old = join(ws, "projects", "left");
	await rename(path, old);
	const after = registry(ws);
	const before = { id: after.id, version: 1, groups: [] };
	const marker = join(ws, workspaceMarker);
	await writeFile(marker, JSON.stringify(before));
	const config = join(ws, "devkit", "config.yml");
	const original = (await readFile(config, "utf8")).replaceAll("./repo-left", "./projects/left");
	await writeFile(config, original);
	await rename(join(old, "devkit"), join(old, ".devkit"));
	const c = new Core(old, { enableWatchers: false });
	return { ws, path, old, before, marker, config, original, c };
}
it("recovers interrupted flat layout publication and explicitly migrates bound immutable checkpoints", async () => {
	const { ws, path, old, before, marker, config, original, c } = await flatFixture();
	const t = (await c.createTaskFromInput({ title: "Retain" }, false)).task.id;
	const saved = (await continuity(c, "save", t, { ...options(), ...initial })) as { id: string };
	await continuity(c, "bind", t, { ...options(), session: "test", expected: saved.id });
	const legacyFile = join((await context(c, "codex", store)).disk.folder, saved.id + ".json");
	const bytes = await readFile(legacyFile);
	const preview = await migrateLayout(ws);
	const attachment = join(".devkit", "sample.bin");
	await writeFile(join(old, attachment), new Uint8Array([0, 255]));
	await expect(migrateLayout(ws, true, preview.revision)).rejects.toThrow("Stale");
	await mkdir(path);
	await expect(migrateLayout(ws)).rejects.toThrow("exists");
	await rm(path, { recursive: true });
	const fresh = await migrateLayout(ws);
	await migrateLayout(ws, true, fresh.revision);
	const after = registry(ws);
	const updated = await readFile(config, "utf8");
	const step = {
		id: "left",
		identity: directoryIdentity(path),
		digest: await inventory(path, (await readdir(path)).sort()),
	};
	await writeFile(marker, JSON.stringify(before));
	await writeFile(
		join(ws, layoutJournal),
		JSON.stringify({
			version: 1,
			root: directoryIdentity(ws),
			before,
			after,
			config: original,
			updated,
			steps: [step],
		}),
	);
	expect(() => registry(ws)).toThrow("pending");
	await writeFile(join(path, attachment), "different");
	await expect(recoverLayout(ws)).rejects.toThrow("integrity");
	expect(() => registry(ws)).toThrow("pending");
	await writeFile(join(path, attachment), new Uint8Array([0, 255]));
	expect(await recoverLayout(ws)).toBe("rolled back");
	expect(await readFile(config, "utf8")).toBe(original);
	expect(await readFile(join(old, attachment))).toEqual(Buffer.from([0, 255]));
	await migrateLayout(ws, true, fresh.revision);
	const moved = new Core(path, { enableWatchers: false });
	await changeRegistration(ws, "left", "detach");
	await changeRegistration(ws, "left", "restore");
	const preview2 = await migrateCheckpoints(moved, "codex", store);
	await expect(migrateCheckpoints(moved, "codex", store, true, "wrong")).rejects.toThrow("expected");
	await migrateCheckpoints(moved, "codex", store, true, preview2.revision);
	expect(await readFile(legacyFile)).toEqual(bytes);
	const migrated = await context(moved, "codex");
	expect(await readFile(join(migrated.disk.folder, t, saved.id + ".json"))).toEqual(bytes);
	expect(await continuity(moved, "bootstrap", undefined, { agent: "codex", session: "test" })).toMatchObject({
		task: t,
		progress: { next: initial.next },
		drift: ["owner"],
		ready: false,
	});
	await expect(migrateCheckpoints(moved, "codex", store)).rejects.toThrow("exists");
});

it("moves detached descendants and rejects stale sessions until explicit owner reconciliation", async () => {
	const ws = join(base, "nested");
	const choices = ["left", "right"].map((id) => ({ id, source: join(base, id), name: "Same" }));
	for (const item of choices) await $`git init -q ${item.source}`.quiet();
	await createExternal(ws, "Desk", choices);
	const project = await createGroup(ws, "project", "Same", ["left", "right"]);
	const old = ownerPath(ws, "left");
	const c = new Core(old, { enableWatchers: false });
	const t = (await c.createTaskFromInput({ title: "Scoped" }, false)).task.id;
	const saved = (await continuity(c, "save", t, { agent: "codex", ...initial })) as { id: string };
	const stale = await context(c, "codex");
	await changeRegistration(ws, "left", "detach");
	const org = await createGroup(ws, "organization", "Same", [project]);
	const path = join(ws, org, project, "repo-left");
	expect(ownerPath(ws, "left")).toBe(path);
	await expect(stale.check()).rejects.toThrow();
	await expect(context(new Core(path), "codex")).rejects.toThrow();
	await changeRegistration(ws, "left", "restore");
	const moved = new Core(path, { enableWatchers: false });
	expect(await continuity(moved, "resume", t, { agent: "codex" })).toMatchObject({
		id: saved.id,
		drift: ["owner"],
		ready: false,
	});
	await continuity(moved, "save", t, { agent: "codex", expected: saved.id, acceptDrift: true, ...initial });
	expect((await context(moved, "codex")).disk.load(t, true)?.id).toBe(saved.id);
	const parent = join(ws, org, project);
	await writeFile(join(parent, "devkit.config.yml"), "devkit_directory: repo-left/devkit\n");
	expect(() => new Core(parent)).toThrow();
});

it("rejects incomplete journal steps without orphaning already moved records", async () => {
	const { ws, config, original, before, marker, path } = await flatFixture();
	const p = await migrateLayout(ws);
	await migrateLayout(ws, true, p.revision);
	const after = registry(ws);
	const updated = await readFile(config, "utf8");
	await writeFile(marker, JSON.stringify(before));
	const journal = join(ws, layoutJournal);
	await writeFile(
		journal,
		JSON.stringify({ version: 1, root: directoryIdentity(ws), before, after, config: original, updated, steps: [] }),
	);
	await expect(recoverLayout(ws)).rejects.toThrow("journal");
	expect(await readFile(config, "utf8")).toBe(updated);
	expect(() => registry(ws)).toThrow("pending");
	expect(await readdir(path)).toContain(".devkit");
});

it("invalidates a live workspace session after moving to owner-local continuity", async () => {
	const { ws } = await flatFixture();
	const central = new Core(ws, { enableWatchers: false });
	const grant = await openTools(ws, ".", ["."]);
	const id = (await central.createTaskFromInput({ title: "Central" }, false)).task.id;
	const session = await openContinuitySession(central, id, options());
	const first = (await session("save", initial, new AbortController().signal)) as { id: string };
	const preview = await migrateLayout(ws);
	await migrateLayout(ws, true, preview.revision);
	expect(await grant.call("scopes", {}, new AbortController().signal)).toMatchObject({ scopes: [] });
	const active = new Core(ws, { enableWatchers: false });
	const migration = await migrateCheckpoints(active, "codex", store);
	await migrateCheckpoints(active, "codex", store, true, migration.revision);
	await expect(session("save", { ...initial, expected: first.id }, new AbortController().signal)).rejects.toThrow(
		"Scope changed",
	);
	expect(await continuity(active, "resume", id, options())).toMatchObject({ ready: false, drift: ["owner"] });
});

it("imports archived checkpoint history alongside active siblings without reactivating retired Tasks", async () => {
	const { ws, c, path } = await flatFixture();
	const archived = (await c.createTaskFromInput({ title: "Archived" }, false)).task.id;
	const first = (await continuity(c, "save", archived, { ...options(), ...initial })) as { id: string };
	expect(await c.archiveTask(archived, false)).toBe(true);
	const active = (await c.createTaskFromInput({ title: "Active" }, false)).task.id;
	await continuity(c, "save", active, { ...options(), ...initial });
	const p = await migrateLayout(ws);
	await migrateLayout(ws, true, p.revision);
	const moved = new Core(path, { enableWatchers: false });
	const m = await migrateCheckpoints(moved, "codex", store);
	expect(m.tasks).toBe(2);
	await migrateCheckpoints(moved, "codex", store, true, m.revision);
	const { disk } = await context(moved, "codex");
	expect(disk.load(archived)?.state.parent).toBe(first.id);
	await expect(continuity(moved, "resume", archived, options())).rejects.toThrow("active Task");
	expect(await continuity(moved, "bootstrap", undefined, options())).toMatchObject({ task: active });
});

it("cancels external managed verification before reporting loss of the owner lock", async () => {
	const ws = join(base, "vault");
	await $`git init -q ${root}`.quiet();
	await createExternal(ws, "Test", [{ id: "left", source: root }]);
	const owner = new Core(ownerPath(ws, "left"), { enableWatchers: false });
	const id = (await owner.createTaskFromInput({ title: "Run" }, false)).task.id;
	await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { build: "bun work.ts" } }));
	await writeFile(join(root, "work.ts"), 'await Bun.write("child.pid",String(process.pid));await Bun.sleep(30000);');
	const saved = (await continuity(owner, "save", id, { ...options(), ...initial })) as { id: string };
	const control = new AbortController();
	const op = continuity(
		owner,
		"run",
		id,
		{ ...options(), expected: saved.id, check: "build", allowExecution: true },
		control.signal,
	).then(
		() => "unexpected success",
		(err) => err.code,
	);
	try {
		const file = Bun.file(join(root, "child.pid"));
		const start = Date.now();
		while (!(await file.exists()) && Date.now() - start < 4000) await Bun.sleep(20);
		const pid = Number(await file.text());
		if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error("Invalid live child PID");
		expect(await continuity(owner, "status", id, options())).toMatchObject({ operation: "running", ready: false });
		await rm(join(ws, ".scope-left.lock"), { recursive: true });
		expect(await op).toBe("ECOMPROMISED");
		expect(() => process.kill(pid, 0)).toThrow();
		expect(await continuity(owner, "resume", id, options())).toMatchObject({ operation: "interrupted", ready: false });
	} finally {
		control.abort();
		await op;
	}
});

it("keeps a detached repository reserved when both the journal step and owner key are missing", async () => {
	const { ws, path, marker, config, original, before, old } = await flatFixture();
	const source = join(base, "other");
	await $`git init -q ${source}`.quiet();
	const separate = join(base, "other-store");
	await createExternal(separate, "Other", [{ id: "right", source }]);
	await rename(ownerPath(separate, "right"), join(ws, "projects", "right"));
	const p = await migrateLayout(ws);
	await migrateLayout(ws, true, p.revision);
	const after = registry(ws);
	after.repositories = ["left"];
	if (after.legacyPins) delete after.legacyPins.right;
	const step = {
		id: "left",
		identity: directoryIdentity(path),
		digest: await inventory(path, (await readdir(path)).sort()),
	};
	const updated = await readFile(config, "utf8");
	await writeFile(marker, JSON.stringify(before));
	await writeFile(
		join(ws, layoutJournal),
		JSON.stringify({
			version: 1,
			root: directoryIdentity(ws),
			before,
			after,
			config: original,
			updated,
			steps: [step],
		}),
	);
	await expect(recoverLayout(ws)).rejects.toThrow("journal");
	expect(() => registry(ws)).toThrow("pending");
	expect(await readFile(config, "utf8")).toBe(updated);
	await expect(readdir(old)).rejects.toThrow();
	expect(await readdir(join(ws, "repo-right"))).toContain(".devkit-source.json");
});

it("keeps source identity pinned during import and rejects nonempty stale locks", async () => {
	const { ws, c, path } = await flatFixture();
	const id = (await c.createTaskFromInput({ title: "Pinned" }, false)).task.id;
	const parent = join(base, "parent");
	await mkdir(parent);
	const location = join(parent, "private");
	const { disk } = await context(c, "codex", location);
	await continuity(c, "save", id, { ...initial, agent: "codex", store: location });
	const p = await migrateLayout(ws);
	await migrateLayout(ws, true, p.revision);
	const moved = new Core(path, { enableWatchers: false });
	const target = (await context(moved, "codex")).disk.folder;
	const preview = await migrateCheckpoints(moved, "codex", location);
	const lock = join(disk.folder, disk.taskKey(id) + ".lock");
	await mkdir(lock);
	await writeFile(join(lock, "foreign"), "keep");
	await utimes(lock, new Date(0), new Date(0));
	await expect(migrateCheckpoints(moved, "codex", location)).rejects.toThrow("progress");
	await rename(lock, join(base, "foreign-lock"));
	const lists = moved.fs.readWorkingCopyTaskLists.bind(moved.fs);
	let swapped = false;
	moved.fs.readWorkingCopyTaskLists = async () => {
		if (!swapped) {
			swapped = true;
			const original = join(base, "original");
			await rename(parent, original);
			await cp(original, parent, { recursive: true, preserveTimestamps: true });
		}
		return lists();
	};
	await expect(migrateCheckpoints(moved, "codex", location, true, preview.revision)).rejects.toThrow("parent changed");
	await expect(readdir(target)).rejects.toThrow();
});

it("rejects migration of a manifest with a substituted previous ID or a missing parent", async () => {
	const { ws, c, path } = await flatFixture();
	const id = (await c.createTaskFromInput({ title: "History" }, false)).task.id;
	const { disk } = await context(c, "codex", store);
	const first = (await continuity(c, "save", id, { ...options(), ...initial })) as { id: string };
	const second = (await continuity(c, "save", id, { ...options(), ...initial, expected: first.id })) as { id: string };
	const third = (await continuity(c, "save", id, { ...options(), ...initial, expected: second.id })) as { id: string };
	const current = join(disk.folder, disk.taskKey(id) + ".current");
	const bytes = await readFile(current);
	const p = await migrateLayout(ws);
	await migrateLayout(ws, true, p.revision);
	const moved = new Core(path, { enableWatchers: false });
	const pair = { version: 1, current: third.id, previous: first.id };
	await writeFile(current, JSON.stringify({ ...pair, checksum: hash(pair) }));
	await expect(migrateCheckpoints(moved, "codex", store)).rejects.toThrow("previous");
	await writeFile(current, bytes);
	const preview = await migrateCheckpoints(moved, "codex", store);
	const parent = join(disk.folder, second.id + ".json");
	await rename(parent, join(base, "removed"));
	await expect(migrateCheckpoints(moved, "codex", store, true, preview.revision)).rejects.toThrow("chain");
	await rename(join(base, "removed"), parent);
	await migrateCheckpoints(moved, "codex", store, true, preview.revision);
	const target = (await context(moved, "codex")).disk;
	const head = target.load(id);
	expect(head?.state.parent).toBe(third.id);
	expect(target.load(id, true)?.state.parent).toBe(second.id);
	await continuity(moved, "save", id, { agent: "codex", expected: head?.id, acceptDrift: true });
	expect(target.load(id, true)?.id).toBe(head?.id);
});

it("migrates only the committed legacy pair after an interrupted save, including a root", async () => {
	const { ws, c, path } = await flatFixture();
	const { disk } = await context(c, "codex", store);
	const ids = [];
	for (const title of ["First", "Later"]) {
		const id = (await c.createTaskFromInput({ title }, false)).task.id;
		const saveLegacy = async (expected?: string) =>
			(await continuity(c, "save", id, { ...options(), ...initial, expected })) as { id: string };
		const first = await saveLegacy();
		const head: { id: string } = ids.length ? await saveLegacy(first.id) : first;
		const orphan = await saveLegacy(head.id);
		const prefix = join(disk.folder, disk.taskKey(id));
		await writeFile(prefix + ".current", head.id);
		await writeFile(prefix + ".previous", head.id);
		ids.push({ id, first, head, orphan, prefix });
	}
	const p = await migrateLayout(ws);
	await migrateLayout(ws, true, p.revision);
	const moved = new Core(path, { enableWatchers: false });
	const later = ids[1];
	if (!later) throw new Error("Missing fixture");
	const lock = later.prefix + ".lock";
	await mkdir(lock);
	await expect(migrateCheckpoints(moved, "codex", store)).rejects.toThrow("progress");
	await utimes(lock, new Date(0), new Date(0));
	const preview = await migrateCheckpoints(moved, "codex", store);
	const parent = join(disk.folder, later.first.id + ".json");
	const bytes = await readFile(parent);
	await writeFile(parent, "{}");
	await expect(migrateCheckpoints(moved, "codex", store, true, preview.revision)).rejects.toThrow();
	await writeFile(parent, bytes);
	await writeFile(later.prefix + ".previous", later.first.id);
	await expect(migrateCheckpoints(moved, "codex", store, true, preview.revision)).rejects.toThrow("expected");
	await writeFile(later.prefix + ".previous", later.head.id);
	await migrateCheckpoints(moved, "codex", store, true, preview.revision);
	const target = (await context(moved, "codex")).disk;
	for (const { id, first, head, orphan, prefix } of ids) {
		expect(target.load(id)?.state.parent).toBe(head.id);
		expect(target.load(id, true)?.state.parent).toBe(first === head ? undefined : first.id);
		expect(await readFile(prefix + ".previous", "utf8")).toBe(head.id);
		expect(await readFile(join(target.folder, id, orphan.id + ".json"))).toEqual(
			await readFile(join(disk.folder, orphan.id + ".json")),
		);
		const scoped = target.load(id);
		if (!scoped) throw new Error("Missing scoped checkpoint");
		await writeFile(join(target.folder, id, "previous"), scoped.id);
		expect(target.load(id)?.id).toBe(scoped.id);
		expect(target.load(id, true)?.state.parent).toBe(first === head ? undefined : first.id);
	}
	expect(await readdir(lock)).toEqual([]);
});

it("rejects a checkpoint migration preview after a Task changes and verifies the previous pointer", async () => {
	const { ws, c, path } = await flatFixture();
	const id = (await c.createTaskFromInput({ title: "Active" }, false)).task.id;
	const first = (await continuity(c, "save", id, { ...options(), ...initial })) as { id: string };
	const middle = (await continuity(c, "save", id, {
		...options(),
		...initial,
		expected: first.id,
		next: "Review",
	})) as { id: string };
	await continuity(c, "save", id, { ...options(), ...initial, expected: middle.id, next: "Verify" });
	const disk = (await context(c, "codex", store)).disk;
	const prior = join(disk.folder, disk.taskKey(id) + ".previous");
	const current = join(disk.folder, disk.taskKey(id) + ".current");
	const head = disk.load(id);
	if (!head) throw new Error("Missing checkpoint");
	// Exercise the original two-file layout, including a valid but unrelated ancestor.
	await writeFile(current, head.id);
	await writeFile(prior, middle.id);
	const p = await migrateLayout(ws);
	await migrateLayout(ws, true, p.revision);
	const moved = new Core(path, { enableWatchers: false });
	const m = await migrateCheckpoints(moved, "codex", store);
	await moved.updateTaskFromInput(id, { title: "Revised" }, false);
	await expect(migrateCheckpoints(moved, "codex", store, true, m.revision)).rejects.toThrow("expected");
	await writeFile(prior, first.id);
	await expect(migrateCheckpoints(moved, "codex", store)).rejects.toThrow("previous");
	await writeFile(prior, middle.id);
	const fresh = await migrateCheckpoints(moved, "codex", store);
	await migrateCheckpoints(moved, "codex", store, true, fresh.revision);
	expect((await context(moved, "codex")).disk.load(id, true)?.state.parent).toBe(middle.id);
});
