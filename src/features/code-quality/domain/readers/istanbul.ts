import {
	array,
	type Charge,
	coordinate,
	type Emit,
	type Event,
	integer,
	object,
	range,
	requireValue,
	string,
	type Units,
} from "./model.ts";

function point(value: unknown) {
	const p = object(value);
	return { line: coordinate(p.line), column: coordinate(p.column, true) };
}
function location(value: unknown) {
	const loc = object(value);
	return range(point(loc.start), point(loc.end));
}
export function istanbul(root: Record<string, unknown>, add: Emit, charge: Charge) {
	for (const path of Object.keys(root).sort()) {
		const item = object(root[path]);
		requireValue(
			item.path === path && item.bT === undefined,
			"Mismatched path or unsupported truthiness map.",
			"schema",
		);
		if (item._coverageSchema !== undefined)
			requireValue(
				item._coverageSchema === "1a1c01bbd47fc00a2c39e90264f33305004495a9",
				"Unsupported Istanbul schema.",
				"schema",
			);
		const events: Event[] = [];
		const file: Units = { path, lines: new Map(), events, columns: "utf16-zero", lineSemantics: "statement-start-max" };
		for (const [map, key, kind] of [
			["statementMap", "s", "statements"],
			["fnMap", "f", "functions"],
			["branchMap", "b", "branches"],
		] as const) {
			const entries = object(item[map]);
			const counts = object(item[key]);
			const ids = Object.keys(entries).sort();
			requireValue(ids.length === Object.keys(counts).length);
			for (const id of ids) {
				requireValue(
					/^(0|[1-9]\d*)$/.test(id) && Number.isSafeInteger(Number(id)) && Object.hasOwn(counts, id),
					"Invalid Istanbul map identity.",
				);
				const meta = object(entries[id]);
				if (kind === "branches") {
					const hits = array(counts[id]);
					const locations = array(meta.locations);
					requireValue(hits.length && locations.length === hits.length);
					const type = string(meta.type);
					const group = location(meta.loc);
					if (meta.line !== undefined) requireValue(meta.line === group.start.line);
					charge((type.length + id.length) * locations.length);
					for (const [i, loc] of locations.entries())
						events.push({ kind, id: id + ":" + i, type, hits: integer(hits[i]), decl: group, ...location(loc) });
				} else {
					const hits = integer(counts[id]);
					if (kind === "functions")
						events.push({ kind, id, hits, type: string(meta.name), decl: location(meta.decl), ...location(meta.loc) });
					else {
						const loc = location(meta);
						events.push({ kind, id, hits, ...loc });
						const line = loc.start.line;
						file.lines.set(line, Math.max(Number(file.lines.get(line) ?? 0), hits));
					}
				}
			}
		}
		file.totals = {};
		for (const kind of ["branches", "functions", "statements"] as const) {
			const group = events.filter((e) => e.kind === kind);
			file.totals[kind] = { found: group.length, hit: group.filter((e) => e.hits).length };
		}
		add(file);
	}
}
