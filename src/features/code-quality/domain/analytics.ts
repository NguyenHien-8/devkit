import type { aggregateCoverage } from "./campaign.ts";
import { instrumentation } from "./measurement.ts";
import type { Total } from "./readers/model.ts";

export const dimensions = ["lines", "branches", "functions", "statements"] as const;
export const levels = ["repository", "package", "module", "directory", "file"] as const;
export type Dimension = (typeof dimensions)[number];
export type Level = (typeof levels)[number];
export type Report = ReturnType<typeof aggregateCoverage>;
type Measurement = Report["units"][number];
export type Observation = {
	branch?: string;
	id: string;
	execution?: string;
	created?: string;
	evidence?: string;
	limitations?: string[];
	report: Report;
	profile?: string;
	policy: string;
	configuration: string;
	selection?: string;
	trust: string;
	dirty: boolean;
	excluded: { path: string; reason: string }[];
};
export type Point = { line?: number; end?: number; key: string; hit: boolean; weight: number; unknown?: boolean };
export type FileMetric = {
	path: string;
	module: string;
	pkg: string;
	content?: string;
	semantics: string;
	state: string;
	points: Point[];
	total?: Total;
};
export const percent = (n: Total) => (n.found ? (100 * n.hit) / n.found : null);
export function add(to: Total, n: Total) {
	to.found += n.found;
	to.hit += n.hit;
	if (!Number.isSafeInteger(to.found) || !Number.isSafeInteger(to.hit) || n.hit < 0 || n.hit > n.found)
		throw Error("Invalid coverage totals.");
}
export function group(file: FileMetric, level: Level) {
	switch (level) {
		case "repository":
			return ".";
		case "package":
			return file.pkg;
		case "module":
			return file.module;
		case "directory":
			return file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : ".";
		case "file":
			return file.path;
	}
}
export function counter() {
	return { found: 0, hit: 0 };
}
function totals(points: Point[]) {
	const result = counter();
	for (const p of points) add(result, { found: p.weight, hit: p.hit ? p.weight : 0 });
	return result;
}

// Use only the canonical union. Individual producer observations overlap it.
function extract(u: Measurement, metric: Dimension) {
	const points: Point[] = [];
	if (metric === "lines") {
		const checksums = new Map(u.checksums);
		for (const [line, value] of u.lines) points.push({ line, key: checksums.get(line) ?? "", hit: !!value, weight: 1 });
	} else if ((metric === "branches" || metric === "functions") && u[metric]?.length) {
		// Older private snapshots have opaque keys. They remain comparable on identical content.
		const locations = (u as Measurement & { locations?: Partial<Record<Dimension, [number, number | null, string][]>> })
			.locations?.[metric];
		for (const [i, [key, value]] of (u[metric] ?? []).entries()) {
			const [line, end, identity] = locations?.[i] ?? [];
			points.push({
				key: identity ?? key,
				line,
				end: end ?? undefined,
				weight: 1,
				hit: !!value,
				unknown: value === null,
			});
		}
	} else {
		const aliases = new Map<string, Point>();
		for (const e of u.events ?? []) {
			if (e.kind !== metric && !(metric === "statements" && e.kind === "blocks")) continue;
			if (e.hits === undefined && e.covered === undefined) continue;
			const line = e.start?.line;
			const weight = metric === "statements" ? (e.weight ?? 1) : 1;
			if (!weight) continue;
			const hit = !!(e.hits || e.covered);
			const alias = metric === "functions" && e.id !== undefined && u.functionTotals && !u.totals?.functions;
			const prior = alias && aliases.get(String(e.id));
			if (prior) {
				prior.hit ||= hit;
				continue;
			}
			const key = JSON.stringify([
				e.kind,
				e.id,
				alias ? undefined : e.type,
				e.start?.column,
				e.end?.column,
				e.decl,
				e.flags,
				e.target,
				weight,
			]);
			const point = { key, line, end: e.end?.line, weight, hit, unknown: e.hits === null };
			points.push(point);
			if (alias) aliases.set(String(e.id), point);
		}
	}
	const expected =
		(metric === "functions" ? u.functionTotals : metric === "branches" ? u.branchTotals : undefined) ??
		u.totals?.[metric];
	const actual = totals(points);
	if (expected && (expected.hit !== actual.hit || expected.found !== actual.found))
		return { points: [], total: expected };
	return { points, total: points.length ? actual : expected };
}
export function metricFiles(obs: Observation, metric: Dimension) {
	const r = obs.report;
	const units = new Map(r.units.map((u) => [u.path, u]));
	const modules = new Map(r.sources.map((s) => [s.path, s.module]));
	const conflicts = new Set(r.conflicts.filter((c) => c.metric === metric).map((c) => c.path));
	const origins = new Map(
		r.provenance.map((o) => [o.scope, [o.packageRoot, o.modelVersion, instrumentation(o, metric)]]),
	);
	const files = new Map<string, FileMetric>();
	for (const s of r.identity) {
		const u = units.get(s.path);
		const { points, total } = u && !conflicts.has(s.path) ? extract(u, metric) : { points: [], total: undefined };
		const state = conflicts.has(s.path)
			? "conflict"
			: s.classification === "unsupported"
				? "unsupported"
				: !u
					? "unmeasured"
					: !total?.found
						? "unavailable"
						: !total.hit
							? "uncovered"
							: total.hit === total.found
								? "covered"
								: "partial";
		const semantics = JSON.stringify([
			s.language,
			u?.testName,
			u?.mode,
			u?.sourceVersion,
			metric === "lines" ? u?.lineSemantics : u?.columns,
			u?.excludedLines,
			u?.scopes
				.slice()
				.sort()
				.map((scope) => [scope, origins.get(scope)]),
			u?.mappings.filter((m) => m.mapDigest || m.generated).map((m) => [m.scope, m.generated, m.digest, m.mapDigest]),
			u?.observations?.map((o) => [
				o.scope,
				o.mode,
				o.sourceVersion,
				o.excludedLines,
				metric === "lines" ? o.lineSemantics : o.columns,
			]),
		]);
		files.set(s.path, {
			path: s.path,
			pkg: s.packageRoot,
			module: modules.get(s.path) ?? "unknown",
			content: s.content,
			state,
			semantics,
			points,
			total,
		});
	}
	for (const e of obs.excluded)
		if (!files.has(e.path))
			files.set(e.path, {
				path: e.path,
				pkg: "unknown",
				module: "unknown",
				semantics: e.reason,
				state: "excluded",
				points: [],
			});
	return files;
}
export function comparable(base: Observation, next: Observation, metric: Dimension) {
	if (base.report.campaign.repository !== next.report.campaign.repository) return "repository";
	if (base.dirty || next.dirty) return "dirty-worktree";
	if (base.trust !== next.trust || base.trust === "unverified") return "verification";
	if (
		base.profile !== next.profile ||
		JSON.stringify([...base.report.campaign.expected].sort()) !==
			JSON.stringify([...next.report.campaign.expected].sort())
	)
		return "execution-scope";
	if (
		base.policy !== next.policy ||
		base.selection !== next.selection ||
		(next.selection && base.configuration !== next.configuration)
	)
		return "configuration";
	for (const { report } of [base, next]) {
		if (report.status === "invalid" || report.missing.length || report.conflicts.some((c) => c.metric === metric))
			return "incomplete-campaign";
	}
}
export function summary(files: Map<string, FileMetric>) {
	const counts: Record<string, number> = {};
	const total = counter();
	for (const f of files.values()) {
		counts[f.state] = (counts[f.state] ?? 0) + 1;
		if (f.total) add(total, f.total);
	}
	return { ...total, percent: percent(total), files: files.size, counts };
}
export function describe(o: Observation) {
	const r = o.report;
	return {
		snapshot: o.id,
		execution: o.execution,
		created: o.created,
		evidence: o.evidence,
		limitations: o.limitations,
		selection: o.selection,
		revision: r.campaign.revision,
		campaign: r.campaign.campaign,
		repository: r.campaign.repository,
		profile: o.profile,
		trust: o.trust,
		dirty: o.dirty,
		status: r.status,
		completeness: r.completeness,
		conflicts: r.conflicts.slice(0, 20),
		conflictCount: r.conflicts.length,
		missing: r.missing,
		providers: r.provenance,
		configuration: o.configuration,
		policy: o.policy,
	};
}
