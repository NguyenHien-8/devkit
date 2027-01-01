import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { directory } from "../../../../shared/external-storage.ts";
import type { Core } from "../../../app/devkit.ts";
import { patchFrontmatter } from "../../../infrastructure/markdown/frontmatter.ts";
import { parseMilestone } from "../../../infrastructure/markdown/parser.ts";
import { requirePhysicalFile } from "../../../infrastructure/storage/physical-records.ts";
import { decodeUtf8 } from "../../../infrastructure/storage/utf8.ts";
import { assertRevision } from "../../../shared/revision.ts";
import {
	fields,
	optionalText,
	type PlanKind,
	type PlanRecord,
	type PlanText,
	pin,
	planMetadata,
	select,
	textField,
} from "../domain/records.ts";
import { resolveRoadmap } from "./links.ts";
import { planningSnapshot, supportingRecords } from "./progress.ts";
import { allocatePlan, publishPlanningRecord, readPlans, writePlan } from "./storage.ts";

export type PlanChange = PlanText & {
	title?: string;
	description?: string;
	parent?: string | null;
	revision?: string;
	basis?: string;
	evidence?: string;
	references?: string[];
	addReferences?: string[];
	removeReferences?: string[];
};
export type PlanAction = "create" | "edit" | "archive" | "restore" | "verify";

async function editReferences(core: Core, row: PlanRecord, change: PlanChange) {
	const { references, addReferences, removeReferences } = change;
	if (!references && !addReferences && !removeReferences) return;
	if (row.kind !== "specification" || (references && (addReferences || removeReferences)))
		throw new Error("Use one specification reference operation.");
	const records = await supportingRecords(core, true);
	const resolve = (value: string) => {
		const selector = textField(value, "reference");
		const matches = records.filter((r) => r.id === selector || r.reference === selector);
		if (matches.length !== 1 || !matches[0])
			throw new Error("Expected one managed document or decision in this owner.");
		return matches[0].reference;
	};
	const current = new Set(row.references);
	for (const value of removeReferences ?? []) {
		const selector = textField(value, "reference");
		const ref = [...current].find((r) => r === selector || r.startsWith(`.::${selector}#`));
		if (!ref) throw new Error("Reference not linked.");
		current.delete(ref);
	}
	row.references = [
		...new Set(references ? references.map(resolve) : [...current, ...(addReferences ?? []).map(resolve)]),
	];
}

async function changeParent(core: Core, row: PlanRecord, parent: string | null) {
	if (row.kind !== "specification") throw new Error("Only a specification can have a milestone parent.");
	const fs = core.fs;
	const next = parent === null ? undefined : pin(select(await fs.listMilestones(true), parent, "active milestone"));
	if (next === row.parent) return;
	if (row.revision) {
		const lists = await fs.readWorkingCopyTaskLists();
		const children = [
			...lists.activeTasks,
			...lists.archivedTasks,
			...(await fs.listDrafts()),
			...(await fs.listArchivedDrafts()),
		].filter((t) => t.specification === pin(row));
		if ((await fs.findUnreadableTaskFiles(lists)).length)
			throw new Error("Repair unreadable tasks before moving specifications.");
		if (next && children.some((t) => !next.startsWith(`.::${t.milestone}#`)))
			throw new Error(
				"Conflicting task milestone. Inspect linked tasks and drafts. Unlink them or align their milestones before moving.",
			);
	}
	row.parent = next;
}

function expectRevision(id: string, revision: string, expected?: string) {
	if (!expected) throw new Error(`Read ${id} and supply its revision.`);
	assertRevision(id, revision, expected);
}

export async function mutatePlan(
	core: Core,
	kind: PlanKind,
	action: PlanAction,
	id: string | undefined,
	change: PlanChange,
	signal?: AbortSignal,
) {
	await core.ensureConfigLoaded();
	const commit = await core.shouldAutoCommit();
	return core.withCreateLock(async () => {
		signal?.throwIfAborted();
		const guard = await core.fs.checkoutGuard();
		const rows = await readPlans(core.fs, kind);
		const create = action === "create";
		const row = create ? allocatePlan(kind, rows, textField(change.title, "title")) : select(rows, id ?? "", kind);
		if (!create) {
			expectRevision(row.id, row.revision, change.revision);
			if (row.archived !== (action === "restore")) throw new Error("Check the current archive state first.");
		}
		if (action === "create" || action === "edit") {
			if (change.title !== undefined) row.title = textField(change.title, "title");
			if (
				row.title.includes("\n") ||
				rows.some((r) => r.id !== row.id && r.title.toLowerCase() === row.title.toLowerCase())
			)
				throw new Error("Choose a unique, single-line title. Inspect the existing list including archived records.");
			if (change.description !== undefined) row.description = textField(change.description, "description");
			for (const field of fields[kind]) if (change[field] !== undefined) row[field] = textField(change[field], field);
			if (change.parent !== undefined) await changeParent(core, row, change.parent);
			await editReferences(core, row, change);
		} else if (action === "verify") {
			if (kind !== "specification") throw new Error("Only a specification can be verified.");
			const snapshot = await planningSnapshot(core);
			const spec = select(snapshot.specs, row.id, kind);
			const detail = snapshot.details.get(spec);
			if (!detail || detail.issues.length || detail.tasks.some((task) => task.quality?.historical))
				throw new Error("Resolve incomplete requirements, references and work before verification.");
			expectRevision("Evidence basis", detail.basis, change.basis);
			const evidence = textField(change.evidence, "evidence");
			if (row.claims.at(-1)?.basis === detail.basis && row.claims.at(-1)?.evidence === evidence)
				throw new Error("Evidence already recorded.");
			row.claims.push({ basis: detail.basis, evidence, at: new Date().toISOString() });
		} else if (action === "archive" || action === "restore") {
			row.archived = action === "archive";
			if (!row.archived && row.parent) select(await core.fs.listMilestones(true), row.parent, "active milestone");
		} else throw new Error("Unknown planning action.");
		await guard();
		const { saved, path } = await writePlan(core.fs, row, signal);
		if (commit) await core.git.addAndCommitFile(`devkit: ${action} ${saved.id}`, path);
		return saved;
	});
}

export async function milestonePlan(
	core: Core,
	id: string,
	change?: { roadmap?: string | null; outcome?: string; releaseGoal?: string; revision?: string },
	signal?: AbortSignal,
) {
	await core.ensureConfigLoaded();
	const fs = core.fs;
	if (!change) {
		const snapshot = await planningSnapshot(core);
		const row = select(snapshot.milestones, id, "milestone");
		return { ...snapshot.milestone(row), revision: row.revision };
	}
	const commit = await core.shouldAutoCommit();
	return core.withCreateLock(async () => {
		const row = select(await fs.listMilestones(true), id, "active milestone");
		const file = await fs.getMilestoneFilePath(row.id);
		if (!file) throw new Error("Milestone not found.");
		directory(dirname(file));
		requirePhysicalFile(file);
		const original = decodeUtf8(await readFile(file));
		const current = parseMilestone(original.replace(/^\uFEFF/, ""));
		if (current.id !== row.id || current.creationKey !== row.creationKey)
			throw new Error("Milestone changed. Read it again.");
		expectRevision(row.id, current.revision ?? "", change.revision);
		const roadmap =
			change.roadmap === undefined
				? current.roadmap
				: change.roadmap === null
					? undefined
					: await resolveRoadmap(fs, change.roadmap);
		const outcome = optionalText(change.outcome, "outcome") ?? current.outcome;
		const releaseGoal = optionalText(change.releaseGoal, "release goal") ?? current.releaseGoal;
		const updated = patchFrontmatter(original, {
			creation_key: current.creationKey ?? randomUUID(),
			...planMetadata({ roadmap, outcome, releaseGoal }),
		});
		const saved = parseMilestone(updated.replace(/^\uFEFF/, ""));
		await publishPlanningRecord(fs, file, row.id, original, updated, signal);
		if (commit) await core.git.addAndCommitFile(`devkit: Update ${row.id}`, file);
		return { record: saved, revision: saved.revision };
	});
}

export async function inspectPlan(core: Core, kind: PlanKind, id: string, includeQuality = true) {
	const snapshot = await planningSnapshot(core, includeQuality);
	const detail =
		kind === "roadmap"
			? snapshot.roadmap(select(snapshot.roadmaps, id, kind))
			: snapshot.details.get(select(snapshot.specs, id, kind));
	if (!detail) throw new Error("Missing planning record.");
	return {
		...detail,
		...("basis" in detail && { affectedTasks: snapshot.affectedTasks(detail.record) }),
		diagnostics: snapshot.diagnostics,
	};
}

export async function listPlans(
	core: Core,
	kind: PlanKind,
	filter: { archived?: boolean; query?: string; parent?: string } = {},
) {
	await core.ensureConfigLoaded();
	const rows = await readPlans(core.fs, kind);
	const query = filter.query?.trim().toLowerCase();
	return rows.filter(
		(row) =>
			row.archived === Boolean(filter.archived) &&
			(!filter.parent || row.parent === filter.parent || row.parent?.startsWith(`.::${filter.parent}#`)) &&
			(!query ||
				[row.id, row.title, row.description, ...fields[kind].map((f) => row[f])]
					.join(" ")
					.toLowerCase()
					.includes(query)),
	);
}
