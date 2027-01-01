import {
	array,
	checkTotal,
	coordinate,
	type Emit,
	type Event,
	integer,
	object,
	put,
	requireValue,
	total,
	type Units,
} from "./model.ts";
export function python(root: Record<string, unknown>, add: Emit) {
	const meta = object(root.meta);
	requireValue(
		Number.isSafeInteger(meta.format) && typeof meta.branch_coverage === "boolean",
		"Unsupported coverage.py schema.",
		"schema",
	);
	const files = object(root.files);
	const totals = new Map<string, number>();
	for (const path of Object.keys(files).sort()) {
		const f = object(files[path]);
		const s = object(f.summary);
		const lines = new Map<number, boolean>();
		const events: Event[] = [];
		const observed = new Set<number>();
		const excluded = new Set(array(f.excluded_lines).map((x) => coordinate(x)));
		requireValue(excluded.size === array(f.excluded_lines).length && s.excluded_lines === excluded.size);
		for (const [key, hit] of [
			["executed_lines", true],
			["missing_lines", false],
		] as const) {
			for (const l of array(f[key])) {
				const n = coordinate(l);
				requireValue(!observed.has(n), "Duplicate line.");
				observed.add(n);
				if (excluded.has(n)) {
					requireValue(hit);
					continue;
				}
				put(lines, n, hit);
			}
		}
		const covered = [...lines.values()].filter(Boolean).length;
		checkTotal(total(s.num_statements, s.covered_lines), lines.size, covered);
		requireValue(s.missing_lines === lines.size - covered);
		const file: Units = {
			path,
			lines,
			lineSemantics: "binary",
			events,
			excludedLines: [...excluded].sort((a, b) => a - b),
		};
		const keys = ["num_statements", "missing_lines", "covered_lines", "excluded_lines"];
		if (meta.branch_coverage) {
			const arcs = new Set<string>();
			for (const [key, covered] of [
				["executed_branches", true],
				["missing_branches", false],
			] as const) {
				for (const arc of array(f[key])) {
					const pair = array(arc);
					const start = { line: coordinate(pair[0]) };
					const target = pair[1];
					requireValue(
						pair.length === 2 &&
							typeof target === "number" &&
							Number.isSafeInteger(target) &&
							target !== 0 &&
							Math.abs(target) <= 2147483647,
					);
					const id = pair.join(",");
					requireValue(!arcs.has(id) && lines.has(start.line) && (!covered || lines.get(start.line)));
					arcs.add(id);
					events.push({ kind: "arcs", start, target, id, covered });
				}
			}
			const hit = events.filter((e) => e.covered).length;
			checkTotal(total(s.num_branches, s.covered_branches), events.length, hit);
			requireValue(s.missing_branches === events.length - hit);
			if (s.num_partial_branches !== undefined) {
				requireValue(
					s.num_partial_branches === events.filter((e) => !e.covered && lines.get(e.start?.line ?? 0)).length,
				);
				keys.push("num_partial_branches");
			}
			file.totals = { arcs: total(events.length, hit) };
			keys.push("num_branches", "covered_branches", "missing_branches");
		} else requireValue(f.executed_branches === undefined && f.missing_branches === undefined);
		for (const key of keys) totals.set(key, integer((totals.get(key) ?? 0) + integer(s[key])));
		add(file);
	}
	const summary = object(root.totals);
	for (const [key, value] of totals) requireValue(summary[key] === value, "Inconsistent coverage.py summary.");
	return String(meta.format);
}
