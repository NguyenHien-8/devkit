import type { Measurement, Origin } from "./campaign.ts";
import type { Event, Metric, Total, Units } from "./readers/model.ts";

export type Sample = { origin: Origin; file: Measurement["files"][number] };
export function measured(f: Units) {
	return Boolean(
		f.lines.size ||
			f.functions?.size ||
			f.branches?.size ||
			f.functionTotals?.found ||
			Object.values(f.totals ?? {}).some((t) => t.found) ||
			f.events?.some((e) => typeof e.hits === "number" || e.covered !== undefined),
	);
}
export function instrumentation(o: Origin, key: Metric) {
	return o.instrumentation?.[key] ?? [o.provider, o.version, o.platform, o.format, o.reportVersion];
}
function semantics({ origin: o, file: f }: Sample, key: Metric) {
	// Equivalence is an explicit producer contract per metric. It cannot override
	// the actual representation, coordinates, source version or exclusions.
	const contract = instrumentation(o, key);
	return JSON.stringify([
		contract,
		f.sourceVersion,
		// Different producer roots are aliases. Different transformations are not.
		f.mappings
			?.filter((m) => m.mapDigest)
			.map((m) => JSON.stringify([m.generated, m.digest, m.mapDigest]))
			.sort()
			.join(",") || undefined,
		f.mode,
		key === "lines" ? (f.lineSemantics ?? "direct") : f.columns,
		f.excludedLines?.slice().sort((a, b) => a - b),
		key === "lines" && f.checksums ? [...f.checksums].sort(([a], [b]) => a - b) : null,
	]);
}
function compatible(group: Sample[], key: Metric) {
	const first = group[0];
	if (!first || group.length === 1) return true;
	const id = semantics(first, key);
	return group.every((s) => semantics(s, key) === id);
}
function eventKey({ kind, id, start, end, decl, type, target, flags, weight }: Event) {
	return JSON.stringify([kind, id, start, end, decl, type, target, flags, weight]);
}
function unionEvents(group: Sample[], kind: Metric) {
	const union = new Map<string, Event>();
	for (const { file } of group) {
		const seen = new Set<string>();
		for (const event of file.events ?? []) {
			if (event.kind !== kind) continue;
			if (event.covered === undefined && event.hits === undefined) return;
			const id = eventKey(event);
			if (seen.has(id)) return;
			seen.add(id);
			const prior = union.get(id);
			if (!prior) {
				if (file !== group[0]?.file) return;
				union.set(id, { ...event, totals: undefined });
			} else if (event.covered !== undefined) prior.covered = prior.covered || event.covered;
			else if (event.hits != null) prior.hits = Math.max(event.hits, prior.hits ?? 0);
		}
		if (seen.size !== union.size) return;
	}
	return [...union.values()];
}
function countEvents(events: Event[], key: Metric): Total {
	let hit = 0;
	let found = 0;
	for (const e of events) {
		if (key === "regions" && e.type !== "0") continue;
		const weight = key === "statements" ? (e.weight ?? 1) : 1;
		found += weight;
		if (e.covered || e.hits) hit += weight;
	}
	return { found, hit };
}
export function unionFile(samples: Sample[], conflict: (metric: Metric, reason: string) => void): Units {
	const first = samples[0]?.file;
	if (!first) throw new Error("Empty measurement group.");
	if (samples.length === 1) return first;
	const value: Units = { path: first.path, lines: new Map() };
	const rows = samples.filter((s) => s.file.lines.size);
	const base = rows[0]?.file;
	const summaries = samples.filter((s) => s.file.totals?.lines !== undefined && !s.file.lines.size);
	if (summaries.some((s) => s.file.totals?.lines?.found) && !base)
		conflict("lines", "Only aggregate line counts available for overlapping observations");
	if (base) {
		if (
			summaries.length > 0 ||
			!compatible(rows, "lines") ||
			rows.some(
				({ file: f }) => f.lines.size !== base.lines.size || [...f.lines.keys()].some((n) => !base.lines.has(n)),
			)
		) {
			conflict("lines", "Different line semantics, exclusions or executable lines");
		} else {
			value.lineSemantics = base.lineSemantics;
			value.excludedLines = base.excludedLines;
			value.checksums = base.checksums;
			for (const { file } of rows)
				for (const [n, h] of file.lines) {
					const prior = value.lines.get(n);
					value.lines.set(
						n,
						typeof h === "boolean" || typeof prior === "boolean" ? Boolean(h || prior) : Math.max(prior ?? 0, h),
					);
				}
		}
	}
	for (const key of ["functions", "branches"] as const) {
		const group = samples.filter((s) => s.file[key] !== undefined);
		const units = group[0]?.file[key];
		if (!units) continue;
		if (
			samples.some(
				(s) =>
					s.file[key] === undefined &&
					(s.file.totals?.[key] !== undefined || (key === "functions" && s.file.functionTotals !== undefined)),
			) ||
			!compatible(group, key) ||
			group.some(
				({ file }) => file[key]?.size !== units.size || [...(file[key]?.keys() ?? [])].some((id) => !units.has(id)),
			)
		) {
			conflict(key, "Different producer contracts or executable identities");
			continue;
		}
		if (key === "functions") value.functions = new Map();
		else value.branches = new Map();
		for (const { file } of group) {
			for (const [id, n] of file[key] ?? []) {
				if (key === "functions") value.functions?.set(id, Math.max(value.functions.get(id) ?? 0, n ?? 0));
				else if (value.branches)
					value.branches.set(
						id,
						n === null ? (value.branches.get(id) ?? null) : Math.max(value.branches.get(id) ?? 0, n),
					);
			}
		}
	}
	const kinds = new Set<Metric>();
	for (const { file } of samples)
		for (const e of file.events ?? []) if (e.hits !== undefined || e.covered !== undefined) kinds.add(e.kind);
	for (const kind of kinds) {
		const group = samples.filter((s) => s.file.events?.some((e) => e.kind === kind));
		const events = compatible(group, kind) ? unionEvents(group, kind) : undefined;
		if (!events || (kind === "branches" && value.branches) || (kind === "functions" && value.functions)) {
			if (kind === "branches") value.branches = undefined;
			if (kind === "functions") value.functions = undefined;
			conflict(kind, "Different native event identities or instrumentation");
			continue;
		}
		value.events ??= [];
		for (const event of events) value.events.push(event);
		value.totals ??= {};
		const totals = value.totals;
		if (kind === "functions" && group[0]?.origin.format === "lcov") {
			const aliases = new Map<string, boolean>();
			for (const e of events) if (e.id) aliases.set(e.id, Boolean(aliases.get(e.id) || e.hits));
			value.functionTotals = { found: aliases.size, hit: [...aliases.values()].filter(Boolean).length };
		} else if (kind !== "segments") {
			totals[kind] = countEvents(events, kind);
			if (kind === "blocks") totals.statements = countEvents(events, "statements");
		}
	}
	// Anonymous counters stay on the original observation. They cannot supply
	// an additional denominator or substitute for missing unit identities.
	if (!measured(value) && !summaries.length && samples.some((s) => measured(s.file)))
		conflict("lines", "No compatible executable identities");
	return value;
}
