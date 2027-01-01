import type { Core } from "../../../app/devkit.ts";
import { taskWithDetails } from "../../../infrastructure/markdown/task-body.ts";
import { getRevision } from "../../../shared/revision.ts";
import { isTerminalStatus } from "../../../shared/terminal-status.ts";
import type { Milestone } from "../../milestones/types/milestones.ts";
import { createReadinessGraph, dependencyBlockers, getTaskReadiness } from "../../tasks/domain/readiness.ts";
import { taskRevision } from "../../tasks/domain/task-fields.ts";
import { canonicalTaskId } from "../../tasks/domain/task-id.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import { fields, type PlanRecord, pin } from "../domain/records.ts";
import { readPlans } from "./storage.ts";

// MCP must keep its admission slot until every read has settled on failure.
async function readTogether<T extends readonly unknown[]>(reads: readonly [...T]) {
	const results = await Promise.allSettled(reads);
	return results.map((r) => {
		if (r.status === "rejected") throw r.reason;
		return r.value;
	}) as { [K in keyof T]: Awaited<T[K]> };
}
function index<T>(rows: T[], key: (row: T) => string | undefined) {
	const buckets = new Map<string, T[]>();
	for (const row of rows) {
		const k = key(row);
		if (!k) continue;
		const group = buckets.get(k);
		if (group) group.push(row);
		else buckets.set(k, [row]);
	}
	return (key?: string) => (key ? (buckets.get(key) ?? []) : []);
}

// Only managed records with durable local identities are link targets. Content changes
// affect claims independently of the identity used to follow a link.
export async function supportingRecords(core: Core, needed: boolean) {
	if (!needed) return [];
	const [docs, decisions] = await readTogether([core.fs.listDocuments(), core.fs.listDecisions()]);
	return [
		...docs
			.filter((d) => d.id)
			.map((d) => ({ id: d.id, born: d.createdDate, revision: d.revision, status: "document" })),
		...decisions.map((d) => ({
			id: d.id,
			born: d.date,
			revision: d.revision,
			status: d.supersededBy ? "superseded" : d.status,
		})),
	]
		.filter((r) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(r.born))
		.map(({ id, born, revision, status }) => ({
			id,
			reference: `.::${id}#${getRevision(JSON.stringify([id, born]))}`,
			revision,
			status,
		}));
}

export async function planningSnapshot(core: Core) {
	const fs = core.fs;
	const [roadmaps, specs, active, archived, lists, config, drafts, linksArchived] = await readTogether([
		readPlans(fs, "roadmap"),
		readPlans(fs, "specification"),
		fs.listMilestones(true),
		fs.listArchivedMilestones(true),
		fs.readWorkingCopyTaskLists(),
		fs.loadConfig(),
		fs.listDrafts(),
		fs.listArchivedDrafts(),
	]);
	const [references, unreadable] = await readTogether([
		supportingRecords(
			core,
			specs.some((s) => s.references.length > 0),
		),
		fs.findUnreadableTaskFiles(lists),
	]);
	const graph = createReadinessGraph({
		tasks: lists.activeTasks,
		archivedTasks: lists.archivedTasks,
		statuses: config?.statuses,
	});
	const milestones = [...active, ...archived];
	const all = [...lists.activeTasks, ...lists.archivedTasks];
	const byTask = index(all, (t) => canonicalTaskId(t.id));
	const bySpec = index(all, (t) => t.specification);
	const byId = index(milestones, (m) => m.id);
	const aliases = index(milestones, (m) => m.title.trim().toLowerCase());
	const byMilestone = index(all, (t) => {
		const value = t.milestone?.trim().toLowerCase();
		if (!value) return;
		if (byId(value).length) return value;
		const matches = aliases(value);
		return matches.length === 1 ? matches[0]?.id : value;
	});
	const byDraft = index([...drafts, ...linksArchived], (t) => t.specification);
	const byParent = index(specs, (s) => s.parent);
	const byRoadmap = index(milestones, (m) => m.roadmap);

	const milestonePin = (m: Milestone) => (m.creationKey ? pin(m) : undefined);
	const byPin = index(milestones, milestonePin);
	const byReference = index(references, (r) => r.reference);
	const roadmapByPin = new Map(roadmaps.map((r) => [pin(r), r]));
	const specByPin = new Map(specs.map((s) => [pin(s), s]));
	const diagnostics: string[] = [];
	const downstream = index(
		all.flatMap((t) => t.dependencies.map((dep) => ({ dep: canonicalTaskId(dep), id: t.id }))),
		(pair) => pair.dep,
	);
	for (const t of [...all, ...drafts, ...linksArchived]) {
		if (t.specification && !specByPin.has(t.specification)) diagnostics.push(`${t.id} has a stale specification`);
	}
	for (const m of milestones)
		if ((m.roadmap && !roadmapByPin.has(m.roadmap)) || byId(m.id).length !== 1)
			diagnostics.push(`${m.id} has a missing roadmap or duplicate identity`);
	for (const s of specs)
		if (s.parent && byPin(s.parent).length !== 1) diagnostics.push(`${s.id} has a stale milestone`);
	if (unreadable.length) diagnostics.push("Unreadable tasks. Inspect with doctor before verification.");
	const revisions = new Map<Task, string>();
	function revision(t: Task) {
		let value = revisions.get(t);
		if (!value) {
			value = taskRevision(t);
			revisions.set(t, value);
		}
		return value;
	}
	function work(t: Task) {
		const task = taskWithDetails(t);
		const readiness = getTaskReadiness(t, graph);
		const remaining = (task.acceptanceCriteriaItems ?? []).filter((a) => !a.checked).length;
		const dod = (task.definitionOfDoneItems ?? []).filter((a) => !a.checked).length;
		const ambiguous = graph.isAmbiguous(t.id);
		return {
			id: t.id,
			status: t.status,
			title: t.title,
			revision: revision(t),
			specification: t.specification,
			milestone: t.milestone,
			archived: graph.isArchivedRecord(t.id),
			dependencies: t.dependencies,
			dependents: downstream(canonicalTaskId(t.id))
				.map((x) => x.id)
				.sort(),
			...readiness,
			...(graph.isArchivedRecord(t.id) || isTerminalStatus(t.status, graph.statuses)
				? dependencyBlockers(t, graph)
				: {}),
			ambiguous,
			completed: !ambiguous && isTerminalStatus(t.status, graph.statuses),
			remaining,
			dod,
			hasNotes: Boolean(task.implementationNotes || task.finalSummary),
		};
	}
	type Work = ReturnType<typeof work>;
	function totals(rows: Work[]) {
		return {
			total: rows.length,
			completed: rows.filter((t) => t.completed).length,
			ready: rows.filter((t) => t.isReady && !t.archived).length,
			blocked: rows.filter((t) => t.isBlocked || t.ambiguous).length,
			remaining: rows.reduce((n, t) => n + t.remaining + t.dod, 0),
		};
	}
	const direction = (r?: PlanRecord) => r && [pin(r), r.description, ...fields.roadmap.map((k) => r[k])];
	const lineage = (m?: Milestone) =>
		m && [milestonePin(m), m.outcome, m.releaseGoal, m.roadmap, direction(roadmapByPin.get(m.roadmap ?? ""))];
	// Only changes affecting the reviewed requirement and its execution invalidate a claim.
	const taskInputs = new Map<Task, string>();
	function taskBasis(task: Task) {
		let basis = taskInputs.get(task);
		if (basis) return basis;
		const t = taskWithDetails(task);
		const s = specByPin.get(t.specification ?? "");
		basis = getRevision(
			JSON.stringify([
				t.id,
				t.createdDate,
				t.title,
				t.description,
				t.status,
				t.specification,
				t.milestone,
				t.dependencies,
				t.references,
				t.documentation,
				t.decisions,
				t.modifiedFiles,
				t.acceptanceCriteriaItems,
				t.definitionOfDoneItems,
				t.finalSummary,
				t.implementationNotes,
				s && [
					s.parent,
					lineage(byPin(s.parent)[0]),
					s.description,
					...fields.specification.map((k) => s[k]),
					s.references.map((ref) => byReference(ref)),
				],
			]),
		);
		taskInputs.set(task, basis);
		return basis;
	}
	function specification(s: PlanRecord) {
		const key = pin(s);
		const m = byPin(s.parent)[0];
		const tasks = bySpec(key)
			.map(work)
			.sort((a, b) => a.id.localeCompare(b.id, "en"));
		const linked = s.references.map((ref) => (byReference(ref).length === 1 ? byReference(ref)[0] : undefined));
		const issues: string[] = [];
		if (s.parent && (!m || byId(m.id).length !== 1)) issues.push("Missing or ambiguous milestone");
		if (m?.roadmap && !roadmapByPin.has(m.roadmap)) issues.push("Missing roadmap");
		if (m && tasks.some((t) => t.milestone !== m.id)) issues.push("Conflicting task milestone");
		if (linked.some((r) => !r?.revision)) issues.push("Missing or ambiguous supporting reference");
		if (linked.some((r) => r && r.status !== "document" && r.status.toLowerCase() !== "accepted"))
			issues.push("Review unresolved or superseded decisions");
		if (unreadable.length) issues.push("Unreadable task records");
		if (!s.requirements || !s.acceptance) issues.push("Define requirements and acceptance");
		if (!tasks.length) issues.push("No assigned tasks");
		const progress = totals(tasks);
		if (progress.blocked || progress.remaining || progress.completed !== progress.total)
			issues.push("Incomplete, blocked or ambiguous work");
		const inputs = tasks.map((t) => [
			t.id,
			byTask(canonicalTaskId(t.id)).map(taskBasis),
			t.dependencies.map((id) => byTask(canonicalTaskId(id)).map(taskBasis)),
		]);
		const basis = getRevision(
			JSON.stringify([
				key,
				s.parent,
				lineage(m),
				s.description,
				...fields.specification.map((k) => s[k]),
				s.references,
				linked,
				inputs,
				graph.statuses,
			]),
		);
		const latest = s.claims.at(-1);
		const evidence = !latest ? "missing" : latest.basis === basis && !issues.length ? "verified" : "stale";
		return {
			record: s,
			reference: key,
			roadmap: m?.roadmap,
			tasks,
			drafts: byDraft(key).map((d) => d.id),
			references: linked,
			issues,
			progress,
			basis,
			evidence,
			requirementsVerified: evidence === "verified",
			remainingAcceptance: evidence === "verified" ? 0 : (s.acceptance?.split(/\r?\n/).filter(Boolean).length ?? 0),
		};
	}
	const details = new Map(specs.map((s) => [s, specification(s)]));
	function group(children: PlanRecord[], members: Milestone[]) {
		const rows = children.flatMap((s) => details.get(s) ?? []);
		const tasks = [
			...new Set([...members.flatMap((m) => byMilestone(m.id)), ...children.flatMap((s) => bySpec(pin(s)))]),
		].map(work);
		const issues = rows.flatMap((r) => r.issues.map((issue) => `${r.record.id}: ${issue}`));
		const childSet = new Set(children);
		for (const task of tasks) {
			if (!task.specification) continue;
			const spec = specByPin.get(task.specification);
			if (!spec || !childSet.has(spec)) issues.push(`${task.id} has an unresolved or inconsistent specification`);
		}
		for (const m of members) {
			if (m.projectMilestones?.length)
				issues.push(`${m.id} has workspace links outside this owner. Inspect milestone list.`);
			if (byId(m.id).length !== 1 || (m.roadmap && !roadmapByPin.has(m.roadmap)))
				issues.push(`${m.id} has unresolved relationships`);
			if (!byParent(milestonePin(m)).length) issues.push(`${m.id} has no specifications`);
		}
		if (!children.length) issues.push("No specifications");
		if (unreadable.length) issues.push("Unreadable task records");
		const progress = totals(tasks);
		const verified = rows.filter((s) => s.requirementsVerified).length;
		return {
			tasks,
			issues,
			progress,
			specifications: rows.map((r) => ({
				id: r.record.id,
				title: r.record.title,
				archived: r.record.archived,
				evidence: r.evidence,
				progress: r.progress,
			})),
			verified,
			missing: rows.filter((s) => s.evidence === "missing").length,
			stale: rows.filter((s) => s.evidence === "stale").length,
			remainingAcceptance: rows.reduce((n, r) => n + r.remainingAcceptance, 0),
			requirementsVerified:
				!issues.length &&
				verified === rows.length &&
				progress.total > 0 &&
				progress.completed === progress.total &&
				!progress.blocked &&
				!progress.remaining,
		};
	}
	return {
		diagnostics,
		roadmaps,
		specs,
		milestones,
		details,
		roadmap(row: PlanRecord) {
			const members = byRoadmap(pin(row));
			return {
				record: row,
				reference: pin(row),
				milestones: members.map((m) => ({
					id: m.id,
					title: m.title,
					outcome: m.outcome,
					releaseGoal: m.releaseGoal,
					archived: archived.includes(m),
				})),
				...group(
					members.flatMap((m) => byParent(milestonePin(m))),
					members,
				),
			};
		},
		milestone(m: Milestone) {
			return { record: m, archived: archived.includes(m), ...group(byParent(milestonePin(m)), [m]) };
		},
	};
}
