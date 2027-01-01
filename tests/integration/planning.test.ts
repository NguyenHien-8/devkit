import { afterEach, beforeEach, expect, it } from "bun:test";
import { link, mkdir, mkdtemp, readFile, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Core } from "../../src/app/devkit.ts";
import { openTools } from "../../src/app/mcp/tools.ts";
import { MilestoneHandlers } from "../../src/features/milestones/services/milestones.ts";
import { planningRoutes } from "../../src/features/planning/api/routes.ts";
import { pin } from "../../src/features/planning/domain/records.ts";
import { inspectPlan, listPlans, milestonePlan, mutatePlan } from "../../src/features/planning/services/planning.ts";
import { planningSnapshot } from "../../src/features/planning/services/progress.ts";
import { taskRevision } from "../../src/features/tasks/domain/task-fields.ts";
import { normalizeTaskUpdatePayload } from "../../src/features/tasks/domain/task-lifecycle.ts";
import { changeRegistration, createExternal, createGroup } from "../../src/features/workspaces/services/external.ts";
import { resolveScope, scopes } from "../../src/features/workspaces/services/scopes.ts";
import { requirePhysicalFile } from "../../src/infrastructure/storage/physical-records.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { initializeFilesystemTestProject, initializeTestProject, safeCleanup } from "../support/test-utils.ts";

let base: string;
let core: Core;
beforeEach(async () => {
	base = await realpath(await mkdtemp(join(tmpdir(), "devkit-planning-")));
	core = new Core(base, { enableWatchers: false });
	await initializeFilesystemTestProject(core, "Planning");
});
afterEach(async () => {
	await safeCleanup(base);
});
function cli(...args: string[]) {
	const result = Bun.spawnSync([process.execPath, getTestCliPath(), ...args], { cwd: base });
	if (result.exitCode !== 0) throw new Error(result.stderr.toString() + result.stdout.toString());
	return result.stdout.toString();
}
it("preserves metadata on draft promotion, caller edits and scoped API reads", async () => {
	const { spec } = await hierarchy();
	const created = await core.createTaskFromInput({
		title: "Research",
		specification: spec.id,
		status: "Draft",
		implementationPlan: "Inspect",
	});
	const draft = await core.fs.loadDraft(created.task.id);
	if (!draft) throw Error("Expected draft");
	expect(draft.specification).toBe(pin(spec));
	const edited = await core.updateDraftFromInput(
		{ filePath: draft.filePath ?? "", canonicalId: draft.id },
		{
			title: "Research and implement",
			expectedRevision: taskRevision(draft),
		},
	);
	expect(edited.specification).toBe(pin(spec));
	await core.promoteDraft(draft.id);
	const [task] = await core.fs.listTasks();
	if (!task) throw Error("Expected task");
	expect(task.specification).toBe(pin(spec));
	expect(normalizeTaskUpdatePayload({ specification: null }).ok).toBe(false);
	const routes = planningRoutes(core);
	const endpoint = routes["/api/specifications/:id"];
	const req = Object.assign(new Request("http://localhost/api/specifications/spec-1"), { params: { id: spec.id } });
	expect(await (await endpoint.GET(req)).json()).toMatchObject({ record: { id: spec.id }, progress: { total: 1 } });
	const edit = await core.updateTaskFromInput(task.id, {
		description: "Shared edit",
		expectedRevision: taskRevision(task),
	});
	expect(edit.specification).toBe(pin(spec));
	await expect(
		core.updateTaskFromInput(task.id, { specification: null, expectedRevision: taskRevision(task) }),
	).rejects.toThrow("changed");
	const unlinked = await core.updateTaskFromInput(task.id, {
		specification: null,
		expectedRevision: taskRevision(edit),
	});
	expect(unlinked.specification).toBeUndefined();
	expect(unlinked.milestone).toBe(task.milestone);
});
it("rejects partial milestone cleanup before changing any task and handles a BOM", async () => {
	const { spec, m } = await hierarchy();
	const { task } = await core.createTaskFromInput({ title: "Standalone", milestone: m.id });
	await core.createTaskFromInput({ title: "Bound", specification: spec.id });
	const file = (await core.fs.loadTask(task.id))?.filePath;
	if (!file) throw Error();
	const before = await readFile(file);
	await expect(new MilestoneHandlers(core).removeMilestone({ name: m.id })).rejects.toThrow("unlink");
	expect(await readFile(file)).toEqual(before);
	const path = await core.fs.getMilestoneFilePath(m.id);
	if (!path) throw Error();
	await writeFile(path, `\uFEFF${await readFile(path, "utf8")}`);
	const view = await milestonePlan(core, m.id);
	await milestonePlan(core, m.id, { revision: view.revision, outcome: "Revised" });
	expect((await readFile(path, "utf8")).startsWith("\uFEFF")).toBe(true);
	await core.renameMilestone(m.id, "Renamed", false);
	expect((await core.fs.loadMilestone(m.id))?.outcome).toBe("Revised");
	expect((await inspectPlan(core, "specification", spec.id)).progress.total).toBe(1);
	expect(await milestonePlan(core, m.id)).toMatchObject({ progress: { total: 2 } });
});
it("preserves opaque Markdown on rename, rejects lost parents, duplicate creation and interrupted writes", async () => {
	const { spec } = await hierarchy();
	const path = join(core.fs.devkitDir, "specifications", `${spec.id}.md`);
	const body = "    indented code  \r\n\r\nnext  \r\n";
	await writeFile(path, (await readFile(path, "utf8")).replaceAll("\n", "\r\n") + body);
	const [current] = await listPlans(core, "specification");
	if (!current) throw Error();
	const renamed = await mutatePlan(core, "specification", "edit", spec.id, {
		title: "Changed",
		revision: current.revision,
	});
	expect((await readFile(path, "utf8")).endsWith(body)).toBe(true);
	const before = await readFile(path);
	await expect(mutatePlan(core, "specification", "create", undefined, { title: "changed" })).rejects.toThrow("unique");
	await expect(
		mutatePlan(
			core,
			"specification",
			"edit",
			spec.id,
			{ title: "Aborted", revision: renamed.revision },
			AbortSignal.abort(),
		),
	).rejects.toThrow();
	await expect(mutatePlan(core, "specification", "edit", spec.id, { title: "Stale" })).rejects.toThrow("revision");
	expect(await readFile(path)).toEqual(before);
});
it("uses custom terminal status and protects a human reassignment in a standalone store", async () => {
	const config = await core.fs.loadConfig();
	if (!config) throw Error();
	await core.fs.saveConfig({
		...config,
		prefixes: { task: "lab" },
		statuses: ["Inbox", "Building", "Released"],
		defaultStatus: "Inbox",
	});
	const local = new Core(base, { enableWatchers: false });
	const spec = await mutatePlan(local, "specification", "create", undefined, definition);
	const { task } = await local.createTaskFromInput({ title: "Scoped", specification: spec.id, assignee: ["@agent"] });
	expect(task.id).toBe("LAB-1");
	const edit = ["task", "edit", task.id, "-a", "@reviewer"];
	const refused = Bun.spawnSync([process.execPath, getTestCliPath(), ...edit], { cwd: base });
	expect(refused.exitCode).not.toBe(0);
	const token = /--take-over ([a-f0-9]{12})/.exec(refused.stderr.toString() + refused.stdout.toString())?.[1];
	if (!token) throw Error("Missing confirmation");
	cli(...edit, "--take-over", token, "--revision", taskRevision(task), "--plain");
	await expect(
		local.updateTaskFromInput(task.id, { expectedRevision: taskRevision(task), title: "Stale" }),
	).rejects.toThrow("changed");
	const current = await local.fs.loadTask(task.id);
	expect(current?.assignee).toEqual(["@reviewer"]);
	await local.updateTaskFromInput(task.id, { status: "Released" });
	expect(await inspectPlan(local, "specification", spec.id)).toMatchObject({
		progress: { completed: 1 },
		evidence: "missing",
	});
});
it("traces transitive evidence across specifications without changing direct readiness", async () => {
	const { spec } = await hierarchy();
	const upstream = await mutatePlan(core, "specification", "create", undefined, { ...definition, title: "Foundation" });
	const done = async (title: string, specification: string, dep?: string) =>
		(await core.createTaskFromInput({ title, status: "Done", specification, dependencies: dep ? [dep] : [] })).task;
	const c = await done("C", upstream.id);
	const b = await done("B", upstream.id, c.id);
	const a = await done("A", spec.id, b.id);
	const detail = async () => {
		const view = await inspectPlan(core, "specification", spec.id);
		if (!("basis" in view)) throw Error();
		return view;
	};
	const first = await detail();
	await mutatePlan(core, "specification", "verify", spec.id, {
		basis: first.basis,
		revision: spec.revision,
		evidence: "Reviewed",
	});
	await core.createTaskFromInput({ title: "Unrelated" });
	expect((await detail()).evidence).toBe("verified");
	await core.updateTaskFromInput(c.id, { description: "Changed result" });
	const changed = await detail();
	expect(changed.evidence).toBe("stale");
	await mutatePlan(core, "specification", "verify", spec.id, {
		basis: changed.basis,
		revision: changed.record.revision,
		evidence: "Reviewed again",
	});
	await core.updateTaskFromInput(c.id, { status: "To Do" });
	const reopened = await detail();
	expect(reopened).toMatchObject({
		evidence: "stale",
		progress: { completed: 1, blocked: 1 },
		tasks: [{ id: a.id, status: "Done", isBlocked: false, verificationBlockers: [c.id] }],
	});
	expect(reopened.record.claims).toHaveLength(2);
	expect(await inspectPlan(core, "specification", upstream.id)).toMatchObject({ affectedTasks: [a.id] });
	await expect(
		mutatePlan(core, "specification", "verify", spec.id, {
			basis: reopened.basis,
			revision: reopened.record.revision,
			evidence: "Wrong",
		}),
	).rejects.toThrow("Resolve");
	await core.updateTaskFromInput(c.id, { status: "Done" });
	expect((await detail()).evidence).toBe("stale");
});
it("rejects missing, ambiguous and cyclic prerequisite chains after manual changes", async () => {
	const { spec } = await hierarchy();
	const { task: c } = await core.createTaskFromInput({ title: "C", status: "Done" });
	const { task: b } = await core.createTaskFromInput({ title: "B", status: "Done", dependencies: [c.id] });
	await core.createTaskFromInput({ title: "A", status: "Done", dependencies: [b.id], specification: spec.id });
	const file = (await core.fs.loadTask(c.id))?.filePath;
	if (!file) throw Error();
	const raw = await readFile(file, "utf8");
	expect(raw).toContain("dependencies: []");
	const verify = async () => expect((await inspectPlan(core, "specification", spec.id)).progress.blocked).toBe(1);
	for (const id of ["TASK-999", b.id]) {
		await writeFile(file, raw.replace("dependencies: []", `dependencies: [${id}]`));
		await verify();
	}
	await writeFile(file, raw);
	const alias = join(core.fs.tasksDir, "task-1 - Duplicate.md");
	await writeFile(alias, raw);
	await verify();
	await unlink(alias);
	await core.archiveTask(c.id, false);
	expect((await inspectPlan(core, "specification", spec.id)).progress.blocked).toBe(0);
});
it("reassesses human edits to supporting decisions and parent outcomes while keeping prior claims", async () => {
	const { spec, m } = await hierarchy();
	const decision = await core.createDecisionFromInput({ title: "Policy", status: "accepted", context: "Initial" });
	await mutatePlan(core, "specification", "edit", spec.id, { revision: spec.revision, addReferences: [decision.id] });
	await core.createTaskFromInput({ title: "Implement", status: "Done", specification: spec.id });
	const review = async (evidence: string) => {
		const view = await inspectPlan(core, "specification", spec.id);
		if (!("basis" in view)) throw Error();
		await mutatePlan(core, "specification", "verify", spec.id, {
			revision: view.record.revision,
			basis: view.basis,
			evidence,
		});
	};
	await review("Initial");
	await core.updateDecisionFromInput(decision.id, { context: "Updated" });
	expect(await inspectPlan(core, "specification", spec.id)).toMatchObject({ evidence: "stale" });
	await review("Reassessed");
	await milestonePlan(core, m.id, { revision: m.revision, outcome: "New outcome" });
	expect(await inspectPlan(core, "specification", spec.id)).toMatchObject({
		evidence: "stale",
		record: { claims: [{ evidence: "Initial" }, { evidence: "Reassessed" }] },
	});
});
it("checks reopened blockers on completed work and retains claims after label edits", async () => {
	const { spec } = await hierarchy();
	const prerequisite = (await core.createTaskFromInput({ title: "Pre", status: "Done" })).task;
	const { task } = await core.createTaskFromInput({
		title: "Work",
		specification: spec.id,
		dependencies: [prerequisite.id],
		status: "Done",
	});
	const view = await inspectPlan(core, "specification", spec.id);
	if (!("basis" in view)) throw Error();
	const accepted = await mutatePlan(core, "specification", "verify", spec.id, {
		basis: view.basis,
		revision: spec.revision,
		evidence: "Observed",
	});
	await core.updateTaskFromInput(task.id, { labels: ["cosmetic"] });
	expect((await inspectPlan(core, "specification", spec.id)).requirementsVerified).toBe(true);
	await core.updateTaskFromInput(prerequisite.id, { status: "In Progress" });
	const stale = await inspectPlan(core, "specification", spec.id);
	expect(stale).toMatchObject({ evidence: "stale", progress: { blocked: 1, completed: 1 } });
	await expect(
		mutatePlan(core, "specification", "verify", spec.id, {
			basis: view.basis,
			revision: accepted.revision,
			evidence: "Repeat",
		}),
	).rejects.toThrow();
});
it("links real documents and decisions and rejects ambiguous or missing targets", async () => {
	const doc = await core.createDocumentWithId("Contract", "Offline");
	const decision = await core.createDecisionFromInput({ title: "Choose", context: "Plan", decision: "Go" });
	const spec = await mutatePlan(core, "specification", "create", undefined, {
		...definition,
		references: [doc.id, decision.id],
	});
	const view = await inspectPlan(core, "specification", spec.id);
	expect(view.issues).toContain("Review unresolved or superseded decisions");
	expect(spec.references).toHaveLength(2);
	await expect(
		mutatePlan(core, "specification", "edit", spec.id, { revision: spec.revision, addReferences: ["doc-999"] }),
	).rejects.toThrow();
});
it("stages only the planned record under repository auto-commit", async () => {
	const repo = join(base, "source");
	await mkdir(repo);
	function git(...args: string[]) {
		const run = Bun.spawnSync(["git", ...args], { cwd: repo });
		if (run.exitCode !== 0) throw Error(run.stderr.toString());
		return run.stdout.toString().trim();
	}
	git("init", "-b", "main");
	git("config", "user.name", "Test");
	git("config", "user.email", "test@example.org");
	const project = new Core(repo, { enableWatchers: false });
	await initializeTestProject(project, "Local", true);
	const config = await project.fs.loadConfig();
	if (!config) throw Error("Missing project config");
	await project.fs.saveConfig({ ...config, autoCommit: true });
	await writeFile(join(repo, "other"), "not mine");
	git("add", "other");
	await mutatePlan(project, "roadmap", "create", undefined, { title: "New" });
	expect(git("show", "--pretty=", "--name-only", "HEAD")).toBe("devkit/roadmaps/r-1.md");
	expect(git("diff", "--cached", "--name-only")).toBe("other");
});
it("evaluates a large owner once and keeps empty parents and interrupted operations unverified", async () => {
	const { spec, road } = await hierarchy();
	const empty = await mutatePlan(core, "roadmap", "create", undefined, { title: "Independent" });
	const { filePath } = await core.createTaskFromInput({ title: "Work", specification: spec.id });
	if (!filePath) throw Error();
	const original = await readFile(filePath, "utf8");
	for (let n = 2; n <= 150; n++)
		await writeFile(join(core.fs.tasksDir, `task-${n} - Work.md`), original.replace("id: TASK-1", `id: TASK-${n}`));
	const snapshot = await planningSnapshot(core);
	expect(snapshot.roadmap(road)).toMatchObject({ progress: { total: 150, ready: 150 }, requirementsVerified: false });
	expect(snapshot.roadmap(empty)).toMatchObject({ progress: { total: 0 }, requirementsVerified: false });
	const specPath = join(core.fs.devkitDir, "specifications", `${spec.id}.md`);
	const prior = await readFile(specPath);
	await writeFile(join(core.fs.devkitDir, "specifications", ".devkit-interrupted.tmp"), "partial");
	expect(await listPlans(core, "specification")).toHaveLength(1);
	expect(await readFile(specPath)).toEqual(prior);
});
const definition = { title: "Auth", acceptance: "Rejected when logged out", requirements: "Authenticated reads" };
async function hierarchy() {
	const road = await mutatePlan(core, "roadmap", "create", undefined, { title: "Reliability", goal: "No lost work" });
	const m = await core.createMilestone("Recovery", undefined, undefined, undefined, {
		roadmap: road.id,
		outcome: "Recovered",
	});
	const spec = await mutatePlan(core, "specification", "create", undefined, { ...definition, parent: m.id });
	return { road, m, spec };
}
it("persists the public CLI hierarchy, projections, revision and filters in independent processes", () => {
	const roadmap = JSON.parse(cli("roadmap", "create", "Platform", "--goal", "Offline", "--json"));
	expect(roadmap).toMatchObject({ schemaVersion: 3, record: { id: "r-1" } });
	cli("milestone", "add", "First", "--roadmap", "r-1", "--release-goal", "Restore");
	const spec = JSON.parse(
		cli(
			"specification",
			"create",
			"Recovery",
			"--milestone",
			"m-0",
			"--requirements",
			"Resume",
			"--acceptance",
			"Never replay",
			"--json",
		),
	).record;
	expect(spec.parent).toStartWith(".::m-0#");
	cli("task", "create", "Implement", "--specification", spec.id, "--plain");
	cli("task", "create", "Standalone", "--plain");
	const selected = JSON.parse(cli("task", "list", "--specification", spec.id, "--json"));
	expect(selected.tasks).toHaveLength(1);
	expect(selected.tasks[0]).toMatchObject({ milestone: "m-0", specification: pin(spec) });
	const view = JSON.parse(cli("roadmap", "view", "r-1", "--json"));
	expect(view.progress).toMatchObject({ ready: 1, total: 1, completed: 0 });
	expect(view.milestones[0].releaseGoal).toBe("Restore");
	expect(cli("specification", "list", "--search", "resume")).toContain("Recovery");
	expect(JSON.parse(cli("search", "Resume", "--type", "specification", "--json")).results[0].data.id).toBe(spec.id);
});
it("uses dependency readiness and explicit reviewed evidence, keeping completed tasks intact on change", async () => {
	const { spec, road } = await hierarchy();
	const first = (await core.createTaskFromInput({ title: "Contract", specification: spec.id })).task;
	const second = (await core.createTaskFromInput({ title: "Test", specification: spec.id, dependencies: [first.id] }))
		.task;
	expect((await inspectPlan(core, "roadmap", road.id)).progress).toMatchObject({ ready: 1, blocked: 1 });
	for (const t of [first, second]) await core.updateTaskFromInput(t.id, { status: "Done" });
	const view = await inspectPlan(core, "specification", spec.id);
	if (!("basis" in view)) throw Error();
	expect(view.requirementsVerified).toBe(false);
	const proof = { revision: spec.revision, basis: view.basis, evidence: "Observed offline rejection" };
	const verified = await mutatePlan(core, "specification", "verify", spec.id, proof);
	expect((await inspectPlan(core, "roadmap", road.id)).requirementsVerified).toBe(true);
	const unchanged = await readFile(second.filePath ?? (await core.fs.loadTask(second.id))?.filePath ?? "");
	await mutatePlan(core, "specification", "edit", spec.id, {
		revision: verified.revision,
		requirements: "New contract",
	});
	expect(await inspectPlan(core, "specification", spec.id)).toMatchObject({
		evidence: "stale",
		progress: { completed: 2 },
		record: { claims: [{ evidence: proof.evidence }] },
	});
	expect(await readFile((await core.fs.loadTask(second.id))?.filePath ?? "")).toEqual(unchanged);
});
it("protects identities, stale revisions, archive recovery and owner isolation", async () => {
	const { road, m, spec } = await hierarchy();
	const other = await mutatePlan(core, "roadmap", "create", undefined, { title: "Other" });
	const second = await core.createMilestone("Unrelated");
	const { task } = await core.createTaskFromInput({ title: "Work", specification: spec.id });
	await expect(core.updateTaskFromInput(task.id, { milestone: second.id })).rejects.toThrow("Conflicting");
	await expect(
		mutatePlan(core, "specification", "edit", spec.id, { parent: second.id, revision: spec.revision }),
	).rejects.toThrow("Conflicting");
	await expect(
		mutatePlan(core, "specification", "edit", spec.id, { parent: "other::m-0", revision: spec.revision }),
	).rejects.toThrow();
	const moved = await milestonePlan(core, m.id, { revision: m.revision, roadmap: other.id });
	expect(moved.record.roadmap).toBe(pin(other));
	expect((await inspectPlan(core, "roadmap", road.id)).progress.total).toBe(0);
	expect((await inspectPlan(core, "roadmap", other.id)).progress.total).toBe(1);
	const edits = await Promise.allSettled(
		["One", "Two"].map((title) =>
			mutatePlan(core, "specification", "edit", spec.id, { revision: spec.revision, title }),
		),
	);
	expect(edits.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	const [winner] = await listPlans(core, "specification");
	if (!winner) throw Error();
	expect(pin(winner)).toBe(pin(spec));
	const file = join(core.fs.devkitDir, "specifications", `${spec.id}.md`);
	const bytes = await readFile(file);
	await expect(mutatePlan(core, "specification", "archive", spec.id, { revision: spec.revision })).rejects.toThrow(
		"changed",
	);
	expect(await readFile(file)).toEqual(bytes);
	const archived = await mutatePlan(core, "specification", "archive", spec.id, { revision: winner.revision });
	await expect(core.createTaskFromInput({ title: "Blocked", specification: spec.id })).rejects.toThrow("Restore");
	const restored = await mutatePlan(core, "specification", "restore", spec.id, { revision: archived.revision });
	expect(pin(restored)).toBe(pin(spec));
	await core.archiveMilestone(m.id);
	await expect(core.deleteArchivedMilestone(m.id)).rejects.toThrow();
	expect(await core.fs.loadArchivedMilestone(m.id)).not.toBeNull();
});
it("refuses silent rebinding on replacement and diagnoses missing or ambiguous records", async () => {
	const { m, spec } = await hierarchy();
	const path = await core.fs.getMilestoneFilePath(m.id);
	if (!path || !m.creationKey) throw Error();
	const old = await readFile(path, "utf8");
	await writeFile(path, old.replace(m.creationKey, crypto.randomUUID()));
	await expect(core.createTaskFromInput({ title: "Should fail", specification: spec.id })).rejects.toThrow("stale");
	expect((await planningSnapshot(core)).diagnostics.join()).toContain("stale milestone");
	await writeFile(join(core.fs.milestonesDir, "m-0 - alias.md"), old);
	await expect(milestonePlan(core, m.id)).rejects.toThrow("ambiguous");
});
it("accepts only a verified replacement pin and rejects foreign hard links", async () => {
	const { spec } = await hierarchy();
	const file = join(core.fs.devkitDir, "specifications", `${spec.id}.md`);
	const pin = join(base, "pin");
	const alias = join(base, "untrusted");
	const other = join(base, "unrelated");
	await writeFile(other, "other");
	const before = await readFile(file);
	await link(file, pin);
	expect(() => requirePhysicalFile(file, pin)).not.toThrow();
	expect(() => requirePhysicalFile(file, other)).toThrow();
	await expect(
		mutatePlan(core, "specification", "edit", spec.id, { revision: spec.revision, title: "Overwritten" }),
	).rejects.toThrow("unlinked");
	await link(file, alias);
	expect(() => requirePhysicalFile(file, pin)).toThrow();
	await unlink(alias);
	await unlink(pin);
	expect(await readFile(file)).toEqual(before);
});
it("refuses unreadable milestone inputs instead of certifying a partial hierarchy", async () => {
	const { road } = await hierarchy();
	const file = join(core.fs.milestonesDir, "m-1 - broken.md");
	await writeFile(file, Buffer.from([0xff, 0x00]));
	await expect(inspectPlan(core, "roadmap", road.id)).rejects.toThrow();
	expect(await core.fs.listMilestones()).toEqual(expect.arrayContaining([expect.objectContaining({ id: "m-0" })]));
});
it("retains pinned plans across relocation and detach without granting access through an old session", async () => {
	const root = join(base, "vault");
	const src = join(base, "first");
	const other = join(base, "second");
	const moved = join(base, "moved");
	for (const dir of [src, other]) {
		await mkdir(dir);
		expect(Bun.spawnSync(["git", "init", "-q"], { cwd: dir }).exitCode).toBe(0);
	}
	await createExternal(root, "Office", [
		{ source: src, id: "a" },
		{ source: other, id: "b" },
	]);
	const project = await createGroup(root, "project", "First", ["a"]);
	const second = await createGroup(root, "project", "Second", ["b"]);
	const org = await createGroup(root, "organization", "Office", [project, second]);
	const items = await scopes(root);
	const signal = new AbortController().signal;
	const old = await openTools(root, "a", []);
	for (const owner of ["a", "b"]) {
		const local = new Core(resolveScope(items, owner).path, { enableWatchers: false });
		const spec = await mutatePlan(local, "specification", "create", undefined, { ...definition, title: owner });
		await local.createTaskFromInput({ title: owner, specification: spec.id });
	}
	const args = { scope: "a", type: "specification", id: "spec-1" };
	const detail = await old.call("get_record", args, signal);
	await rename(src, moved);
	await changeRegistration(root, "a", "relocate", moved);
	await expect(old.call("get_record", args, signal)).rejects.toThrow();
	await changeRegistration(root, "a", "detach");
	const limited = await openTools(root, org, []);
	await expect(limited.call("get_record", args, signal)).rejects.toThrow();
	await changeRegistration(root, "a", "restore");
	await expect(limited.call("get_record", args, signal)).rejects.toThrow();
	const fresh = await openTools(root, org, []);
	expect(await fresh.call("get_record", args, signal)).toEqual(detail);
	expect(await fresh.call("get_record", { ...args, scope: "b" }, signal)).toMatchObject({
		result: [{ owner: "b", tasks: [{ title: "b" }] }],
	});
});
it("requires exact external MCP grants and scope revisions across independent owners", async () => {
	const root = join(base, "vault");
	const source = join(base, "source");
	await mkdir(source);
	expect(Bun.spawnSync(["git", "init", "-q"], { cwd: source }).exitCode).toBe(0);
	await createExternal(root, "Workspace", [{ id: "a", source }]);
	const project = await createGroup(root, "project", "Product", ["a"]);
	const org = await createGroup(root, "organization", "Org", [project]);
	const items = await scopes(root);
	const signal = new AbortController().signal;
	const restricted = await openTools(root, "a", ["a"], true);
	const service = await openTools(root, org, [org, project, "a"], true, true);
	const args = (scope: string) => ({ scope, confirm: true, scopeRevision: resolveScope(items, scope).revision });
	await expect(restricted.call("create_roadmap", { ...args("a"), title: "Denied" }, signal)).rejects.toThrow(
		"Invalid tool",
	);
	for (const owner of ["a", project, org]) {
		const data = { ...args(owner), title: `Goal ${owner}` };
		await expect(service.call("create_roadmap", { ...data, confirm: false }, signal)).rejects.toThrow();
		await expect(service.call("create_roadmap", { ...data, scopeRevision: "stale" }, signal)).rejects.toThrow();
		expect(await service.call("create_roadmap", data, signal)).toMatchObject({
			record: { id: "r-1", title: data.title },
		});
	}
	const local = new Core(resolveScope(items, "a").path);
	const cancelled = new AbortController();
	cancelled.abort();
	const specData = { ...args("a"), ...definition, scopeText: "Local only" };
	await expect(service.call("create_specification", specData, cancelled.signal)).rejects.toThrow();
	expect(await listPlans(local, "specification")).toHaveLength(0);
	expect(await service.call("create_specification", specData, signal)).toMatchObject({
		record: { id: "spec-1", scope: "Local only" },
	});
	const [spec] = await listPlans(local, "specification");
	if (!spec) throw Error("MCP did not publish the specification");
	const { task } = await local.createTaskFromInput({ title: "Local" });
	const input = { ...args("a"), id: task.id, revision: taskRevision(task), specification: spec.id };
	await service.call("manage_task", input, signal);
	await expect(service.call("manage_task", input, signal)).rejects.toThrow("changed");
	expect((await local.fs.loadTask(task.id))?.specification).toBe(pin(spec));
	expect(await restricted.call("get_record", { scope: "a", type: "specification", id: spec.id }, signal)).toMatchObject(
		{ result: [{ owner: "a", progress: { total: 1 } }] },
	);
	expect(await service.call("records", { scope: org, type: "roadmap", aggregate: true }, signal)).toMatchObject({
		result: expect.arrayContaining([
			expect.objectContaining({ owner: "a", roadmaps: [expect.objectContaining({ title: "Goal a" })] }),
		]),
	});
});
