import { queryReferences } from "@devkit/architecture/references";
import type { Core } from "../../../app/devkit.ts";
import { directoryHasGroma } from "../../architecture/domain/groma-references.ts";
import { architectureRegistry } from "../../architecture/services/architecture-work.ts";
import {
	comparable,
	describe,
	dimensions,
	levels,
	metricFiles,
	type Observation,
	summary,
} from "../domain/analytics.ts";
import { type AnalysisOptions, compareFiles } from "../domain/comparison.ts";
import { objects } from "../domain/history.ts";
import { canonicalPath } from "../domain/source-path.ts";
import { coverageStore, type Query } from "./coverage-store.ts";
import { commonBase, revisionDiff } from "./patch.ts";
import { qualitySource, repositoryIdentity, revision } from "./scope.ts";

export const maxAnalysisOffset = 10000;
type Options = Query & {
	cache?: boolean;
	ancestorOnly?: boolean;
	history: string;
	reference?: string;
	snapshot?: string;
	baseline?: string;
	baseRevision?: string;
	mergeBase?: boolean;
	details?: boolean;
	groupBy?: string;
	metric?: string;
	path?: string;
	ownership?: boolean;
};
function choice<T extends string>(values: readonly T[], value: string) {
	const found = values.find((x) => x === value);
	if (!found) throw Error("Choose one of " + values.join(", "));
	return found;
}
export async function architecture(
	core: Core,
	source: string,
	candidate: Observation,
	paths: string[],
	signal: AbortSignal,
) {
	try {
		if (!paths.length || candidate.dirty || !directoryHasGroma(core.fs.rootDir)) return;
		const current = await revision(source, signal);
		if (!current || current.dirty || current.head !== candidate.report.campaign.revision) return;
		const { elements } = await queryReferences({
			root: core.fs.rootDir,
			ids: [],
			sources: paths,
			readText: (path) => core.fs.readProjectFileText(path),
		});
		if (!elements.length) return;
		const { inspectArchitecture } = await import("@devkit/architecture");
		const graph = await inspectArchitecture(core.fs.rootDir, await architectureRegistry(core.fs.rootDir, []));
		const after = await revision(source, signal);
		if (!after || after.dirty || after.head !== current.head) return;
		return elements
			.filter((e) => e.kind === "component")
			.map(({ id, files }) => ({
				component: id,
				files,
				authoredDependencies: graph.relationships
					.filter((r) => r.authored && r.source === id)
					.slice(0, 10)
					.map((r) => r.target),
			}));
	} catch {
		signal.throwIfAborted();
		return;
	}
}

export async function analyzeHistory(core: Core, q: Options, signal: AbortSignal) {
	return (await resolveHistory(core, q, signal)).analysis;
}

type Store = Awaited<ReturnType<typeof coverageStore>>;
export function observation(
	{ id, manifest: m, payload: p }: Awaited<ReturnType<Store["inspect"]>>,
	repository: string,
): Observation {
	if (!p.report || m.repositories[0] !== repository || m.trust === "rollup")
		throw Error("Expected a repository campaign in this owner.");
	return {
		id,
		branch: m.branch,
		report: p.report,
		created: m.created,
		execution: m.execution,
		evidence: m.evidence,
		limitations: p.verification?.limitations,
		policy: p.measurementPolicy ?? p.policy,
		configuration: p.configuration,
		selection: p.verification?.selection,
		dirty: !!p.verification?.revision?.dirty,
		profile: m.profile,
		trust: m.trust,
		excluded: p.excluded ?? [],
	};
}

export async function ancestry(root: string, from: string, to: string, gitSignal: AbortSignal) {
	if (from === to) return { kind: "repeated", ancestor: from };
	const ancestor = await commonBase(root, from, to, gitSignal);
	return { kind: ancestor === from ? "ancestor" : ancestor === to ? "descendant" : "divergent", ancestor };
}

export async function resolveHistory(
	core: Core,
	q: Options,
	signal: AbortSignal,
	filePage?: AnalysisOptions["filePage"],
) {
	const {
		history: action,
		snapshot,
		reference,
		baseline,
		baseRevision,
		mergeBase,
		revision: sha,
		campaign,
		profile,
		scope,
		provider,
		limit = 20,
		offset = 0,
	} = q;
	const metric = choice(dimensions, q.metric ?? "lines");
	const level = choice(levels, q.groupBy ?? "repository");
	const trendMode = action === "trend";
	if (
		!["analyze", "compare", "trend", "patch", "gaps"].includes(action) ||
		!Number.isSafeInteger(limit) ||
		limit < 1 ||
		limit > 100 ||
		!Number.isSafeInteger(offset) ||
		offset < 0 ||
		offset > maxAnalysisOffset
	)
		throw Error("Invalid analysis operation or page.");
	if (q.path) canonicalPath(q.path);
	if (
		(snapshot !== undefined && !snapshot.startsWith("coverage:v1:")) ||
		(reference !== undefined && !reference.startsWith("quality:v1:")) ||
		baseline === ""
	)
		throw Error("Invalid coverage or evidence reference.");
	if (
		(snapshot && reference) ||
		(baseline && baseRevision) ||
		(mergeBase && !baseRevision && !baseline) ||
		((trendMode || action === "analyze") && (baseline || baseRevision)) ||
		(action === "patch" && !baseline && !baseRevision)
	)
		throw Error("Select one candidate and a valid baseline for this operation.");
	for (const rev of [sha, baseRevision])
		if (rev !== undefined && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(rev)) throw Error("Require full Git revisions.");
	const { root, project } = await qualitySource(core);
	const repository = repositoryIdentity(core, root);
	if (q.repository && q.repository !== repository) throw Error("Wrong coverage repository.");
	const store = await coverageStore(core, signal);
	const filter = { repository, campaign, scope, provider, profile };
	async function lookup(ref?: string, revision?: string) {
		if (ref?.startsWith("coverage:")) return ref;
		return (await store.list({ ...filter, revision, evidence: ref, limit: 1 })).results[0]?.id;
	}
	let budget = 128 * 1024 * 1024;
	async function load(id: string): Promise<Observation> {
		signal.throwIfAborted();
		const entry = await store.inspect(id, budget, q.cache);
		budget -= objects(entry.manifest).reduce((n, o) => n + o.bytes, 0);

		return observation(entry, repository);
	}
	const id = await lookup(snapshot ?? reference, sha);
	if (!id) throw Error("No matching coverage snapshot.");
	const current = await load(id);
	const revision = current.report.campaign.revision;
	if (
		(sha && sha !== revision) ||
		(campaign && current.report.campaign.campaign !== campaign) ||
		(profile && current.profile !== profile) ||
		(scope && !current.report.campaign.expected.includes(scope)) ||
		(provider && !current.report.provenance.some((o) => o.provider === provider))
	)
		throw Error("Snapshot does not match query.");
	const options = { filePage, level, path: q.path, limit, offset: trendMode ? 0 : offset };
	let chosen: ReturnType<typeof compareFiles> | undefined;
	const files = metricFiles(current, metric);
	const within = (file: string) => !q.path || file === q.path || file.startsWith(q.path + "/");
	const stats = summary(new Map([...files].filter(([file]) => within(file))));
	let prior: Observation | undefined;
	let selected: string | undefined;
	let selection = "candidate-only";
	let reason: string | undefined;
	let lineage: string | undefined;
	let diff: Awaited<ReturnType<typeof revisionDiff>> | undefined;
	const trend = [];
	const skipped: { id: string; reason: string }[] = [];
	const gitSignal = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
	if (baseline || baseRevision) {
		selection = baseline ? "explicit-reference" : "explicit-revision";
		if (baseline) {
			const ref = await lookup(baseline);
			if (!ref) throw Error("Missing baseline snapshot.");
			prior = ref === id ? current : await load(ref);
		}
		selected = prior?.report.campaign.revision ?? baseRevision;
		if (!selected) throw Error("Missing base revision.");
		try {
			const a = await ancestry(root, selected, revision, gitSignal);
			lineage = a.kind;
			if (mergeBase) {
				selection = "merge-base";
				selected = a.ancestor;
				if (prior?.report.campaign.revision !== selected) prior = undefined;
			} else if (a.kind === "divergent" || a.kind === "descendant") reason = "divergent-history";
		} catch {
			signal.throwIfAborted();
			reason = "history-unavailable";
		}
		if (!prior && reason !== "history-unavailable") {
			const ref = await lookup(undefined, selected);
			if (ref) prior = ref === id ? current : await load(ref);
			else if (action !== "patch") reason ??= "missing-baseline";
		}
	} else if (action !== "analyze") {
		selection = trendMode ? "recent-history" : "latest-compatible-ancestor";
		const page = await store.list({
			...filter,
			before: id,
			offset: trendMode ? offset : 0,
			limit: trendMode ? Math.min(limit, 12) : 12,
		});
		let newer = current;
		let newerFiles = files;
		for (const entry of page.results) {
			if (objects(entry.manifest).reduce((n, o) => n + o.bytes, 0) > budget) {
				skipped.push({ id: entry.id, reason: "byte-budget" });
				break;
			}
			const older = await load(entry.id);
			const oldFiles = metricFiles(older, metric);
			const from = older.report.campaign.revision;
			const to = newer.report.campaign.revision;
			let mismatch = q.ancestorOnly && from === to ? "same-revision" : comparable(older, newer, metric);
			let link = "unavailable";
			let delta: typeof diff | undefined;
			try {
				link = (await ancestry(root, from, to, gitSignal)).kind;
				if (link === "ancestor" || link === "repeated") {
					if (!mismatch) delta = await revisionDiff(root, from, to, gitSignal);
				} else mismatch ??= "divergent-history";
			} catch {
				signal.throwIfAborted();
				mismatch = "history-unavailable";
			}
			const comparison = compareFiles(newerFiles, oldFiles, delta, mismatch, options);
			if (!comparison.totals.comparable.found) mismatch ??= "no-comparable-units";
			if (trendMode) {
				const m = summary(new Map([...oldFiles].filter(([file]) => within(file))));
				trend.push({
					snapshot: older.id,
					campaign: older.report.campaign.campaign,
					created: older.created,
					execution: older.execution,
					revision: from,
					candidate: newer.id,
					lineage: link,
					reason: mismatch,
					state: mismatch ? "incomparable" : comparison.totals.state,
					found: m.found,
					hit: m.hit,
					delta: comparison.totals,
					groups: q.details ? comparison.groups : undefined,
				});
				if (!mismatch) {
					newer = older;
					newerFiles = oldFiles;
				}
			}
			if (mismatch) {
				skipped.push({ id: older.id, reason: mismatch });
				continue;
			}
			if (!prior) {
				chosen = comparison;
				prior = older;
				selected = from;
				diff = delta;
				lineage = link;
			}
			if (!trendMode) break;
		}
		if (!prior) reason = "insufficient-history";
	}
	if (selected && !diff && !current.dirty && reason !== "history-unavailable") {
		try {
			diff = await revisionDiff(root, selected, revision, gitSignal);
		} catch {
			signal.throwIfAborted();
			reason = "history-unavailable";
		}
	}
	if (current.dirty && action !== "analyze") reason = "dirty-worktree";
	if (prior || action === "patch") reason ??= comparable(prior ?? current, current, metric);
	const analysis = chosen ?? compareFiles(files, prior ? metricFiles(prior, metric) : undefined, diff, reason, options);
	const context = q.ownership
		? await architecture(
				core,
				root,
				current,
				analysis.findings.map((f) => f.path),
				signal,
			)
		: undefined;
	signal.throwIfAborted();
	if ((await qualitySource(core)).project !== project) throw Error("Coverage owner changed during analysis.");
	return {
		current,
		prior,
		diff,
		reason,
		analysis: {
			schemaVersion: 1,
			action,
			metric,
			level,
			selection,
			reason,
			lineage,
			candidate: describe(current),
			baseline: prior && describe(prior),
			summary: stats,
			...analysis,
			trend,
			skipped,
			context: context ?? (q.ownership ? "unavailable" : undefined),
			details: q.details
				? {
						changes:
							diff &&
							[...diff.changes.values()]
								.filter((c) => within(c.path))
								.slice(offset, offset + limit)
								.map((c) => ({ ...c, hunks: c.hunks.slice(0, 100), hunkCount: c.hunks.length })),
						files: [...files.values()]
							.filter((f) => within(f.path))
							.slice(offset, offset + limit)
							.map(({ points, ...f }) => ({ ...f, points: points.slice(0, 100), unitCount: points.length })),
					}
				: undefined,
		},
	};
}
