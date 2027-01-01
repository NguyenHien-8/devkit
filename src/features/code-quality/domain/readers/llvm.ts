import {
	array,
	type Charge,
	checkTotal,
	coordinate,
	type Emit,
	type Event,
	integer,
	object,
	put,
	range,
	requireValue,
	string,
	type Total,
	total,
	type Units,
} from "./model.ts";

const metrics = ["lines", "functions", "branches", "regions", "instantiations", "mcdc"] as const;
function summary(raw: unknown) {
	const input = object(raw);
	const result: NonNullable<Units["totals"]> = {};
	requireValue(
		Object.keys(input).every((key) => metrics.some((name) => name === key)),
		"Unknown LLVM counter.",
		"schema",
	);
	for (const name of metrics) {
		if (input[name] === undefined) continue;
		const item = object(input[name]);
		const t = total(item.count, item.covered);
		if (item.percent !== undefined)
			requireValue(
				typeof item.percent === "number" &&
					Number.isFinite(item.percent) &&
					item.percent >= 0 &&
					item.percent <= 100 &&
					(!t.found || Math.abs(item.percent - (100 * t.hit) / t.found) < 0.01),
				"Invalid LLVM percentage.",
			);
		if (item.notcovered !== undefined) requireValue(item.notcovered === t.found - t.hit);
		if (name === "mcdc") requireValue(!t.found, "Unsupported MC/DC coverage.", "schema");
		result[name] = t;
	}
	requireValue(result.lines && result.regions && result.functions, "Incomplete LLVM summary.");
	return result;
}
function point(line: unknown, column: unknown) {
	return { line: coordinate(line), column: coordinate(column) };
}
function span(t: unknown[]) {
	return range(point(t[0], t[1]), point(t[2], t[3]));
}
function simple(x: Record<string, unknown>) {
	for (const key of ["expansions", "mcdc_records"])
		if (x[key] !== undefined) requireValue(!array(x[key]).length, "Unsupported expansion or MC/DC data.", "schema");
}
function branches(rows: unknown) {
	const result: Event[] = [];
	const seen = new Set<string>();
	for (const row of array(rows ?? [])) {
		const t = array(row);
		requireValue(t.length === 9 && t[6] === 0 && t[7] === 0 && t[8] === 4, "Unsupported LLVM branch.", "schema");
		const r = span(t);
		const id = t.slice(0, 4).join(",");
		requireValue(!seen.has(id));
		seen.add(id);
		for (const outcome of [0, 1])
			result.push({ kind: "branches", ...r, type: outcome ? "false" : "true", hits: integer(t[4 + outcome]) });
	}
	return result;
}
export function llvm(root: Record<string, unknown>, add: Emit, charge: Charge) {
	const version = string(root.version);
	requireValue(root.type === "llvm.coverage.json.export", "Unsupported LLVM export version.", "schema");
	const data = array(root.data);
	requireValue(data.length === 1, "Expected one LLVM export object.");
	const entry = object(data[0]);
	const combined = summary(entry.totals);
	const files = new Map<
		string,
		{ path: string; events: Event[]; totals: NonNullable<Units["totals"]>; lines: Map<number, number> }
	>();
	for (const value of array(entry.files)) {
		const f = object(value);
		simple(f);
		const path = string(f.filename);
		const totals = summary(f.summary);
		const events: Event[] = [];
		let previous: { line: number; column: number } | undefined;
		for (const row of array(f.segments ?? [])) {
			const t = array(row);
			requireValue(t.length === 6 && t.slice(3).every((v) => typeof v === "boolean"));
			const start = point(t[0], t[1]);
			if (previous)
				requireValue(previous.line < start.line || (previous.line === start.line && previous.column < start.column));
			previous = start;
			const hits = integer(t[2]);
			requireValue(t[3] || hits === 0);
			events.push({ kind: "segments", start, hits: t[3] ? hits : null, flags: [Boolean(t[4]), Boolean(t[5])] });
		}
		const b = branches(f.branches);
		if (b.length) requireValue(totals.branches, "Missing LLVM branch totals.");
		if (f.branches !== undefined && totals.branches)
			checkTotal(totals.branches, b.length, b.filter((e) => e.hits).length);
		for (const unit of b) events.push(unit);
		put(files, path, { path, totals, events, lines: new Map() });
	}

	const names = new Set<string>();
	for (const value of array(entry.functions ?? [])) {
		const f = object(value);
		simple(f);
		const paths = array(f.filenames);
		const file = files.get(string(paths[0]));
		const id = string(f.name);
		requireValue(file && paths.length === 1 && !names.has(id), "Ambiguous LLVM function.");
		names.add(id);
		const hits = integer(f.count);
		const regions = array(f.regions);
		requireValue(regions.length);
		const regionKeys = new Set<string>();
		charge(id.length * (regions.length + 2 * array(f.branches ?? []).length));
		file.events.push({ kind: "functions", id, hits, ...span(array(regions[0])) });
		for (const row of regions) {
			const r = array(row);
			requireValue(
				r.length === 8 && r[5] === 0 && r[6] === 0 && (r[7] === 0 || r[7] === 2 || r[7] === 3),
				"Unsupported LLVM region.",
				"schema",
			);
			const key = JSON.stringify([span(r), r[7]]);
			requireValue(!regionKeys.has(key), "Duplicate LLVM region.");
			regionKeys.add(key);
			file.events.push({ kind: "regions", id, type: String(r[7]), ...span(r), hits: integer(r[4]) });
		}
		for (const branch of branches(f.branches)) file.events.push({ ...branch, id });
	}
	for (const f of files.values()) {
		if (entry.functions !== undefined) {
			const outcomes = f.events.filter((e) => e.kind === "branches");
			const identity = (e: Event) => JSON.stringify([e.start, e.end, e.type, e.hits]);
			const keyed = outcomes
				.filter((e) => e.id)
				.map(identity)
				.sort();
			const local = outcomes
				.filter((e) => !e.id)
				.map(identity)
				.sort();
			if (keyed.length && local.length)
				requireValue(
					keyed.length === local.length && keyed.every((v, i) => v === local[i]),
					"Conflicting LLVM branch tables.",
				);
			if (keyed.length) {
				const totals = f.totals.branches;
				requireValue(totals);
				checkTotal(totals, keyed.length, outcomes.filter((e) => e.id && e.hits).length);
				if (local.length) f.events = f.events.filter((e) => e.kind !== "branches" || e.id);
			}
			for (const kind of ["functions", "regions"] as const) {
				const units = f.events.filter((e) => e.kind === kind && (kind !== "regions" || e.type === "0"));
				const t = f.totals[kind];
				if (t) checkTotal(t, units.length, units.filter((e) => e.hits).length);
			}
		}
		add({ ...f, columns: "byte-one" });
	}
	for (const key of metrics) {
		const records: Total[] = [];
		for (const f of files.values()) {
			const v = f.totals[key];
			if (v) records.push(v);
		}
		const t = combined[key];
		if (!t) {
			requireValue(!records.length);
			continue;
		}
		requireValue(records.length === files.size);
		checkTotal(
			t,
			records.reduce((a, b) => integer(a + b.found), 0),
			records.reduce((a, b) => integer(a + b.hit), 0),
		);
	}
	return version;
}
