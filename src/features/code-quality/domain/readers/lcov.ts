import { bounded, coordinate, type Event, integer, decimal as number, put, requireValue, type Units } from "./model.ts";

function totals(found: string | undefined, hit: string | undefined, units?: Map<unknown, number | null>) {
	const n = number(found);
	const h = number(hit);
	if (h > n || (units && (n !== units.size || h !== [...units.values()].filter(Boolean).length)))
		throw new Error("Inconsistent coverage totals.");
	return { found: n, hit: h };
}
export function lcov(text: string, add: (file: Units) => void) {
	let fields = new Map<string, string>();
	let lines = new Map<number, number>();
	let branches = new Map<string, number | null>();
	let functions = new Map<string, number>();
	let names = new Map<string, string>();
	let checksums = new Map<number, string>();
	let rows = 0;
	let aliases: Event[] = [];
	const groups = new Map<
		number,
		{ start: { line: number }; end?: { line: number }; names: Set<string>; covered: boolean }
	>();
	let group: number | undefined;
	for (const matched of text.matchAll(/[^\n]+/g)) {
		bounded(++rows <= 2500000 && matched[0].length <= 65536);
		const row = matched[0].replace(/\r$/, "");
		if (!row || row.startsWith("#")) continue;
		if (row === "end_of_record") {
			const path = fields.get("SF");
			if (!path) throw new Error("Missing LCOV source.");
			const file: Units = { path, lines };
			if (fields.has("TN")) file.testName = fields.get("TN");
			if (fields.has("VER")) file.sourceVersion = fields.get("VER");
			if (checksums.size) file.checksums = checksums;
			checksums = new Map();
			if (lines.size || fields.has("LF") || fields.has("LH")) {
				const t = totals(fields.get("LF"), fields.get("LH"), lines.size ? lines : undefined);
				if (!lines.size) file.totals = { lines: t };
			} else requireValue(fields.has("FNF") || fields.has("BRF"), "Missing LCOV measurements.");
			if (groups.size) {
				requireValue(!names.size && !functions.size, "Conflicting LCOV function encodings.");
				let hit = 0;
				for (const entry of groups.values()) {
					requireValue(entry.names.size, "Missing function alias.");
					if (entry.covered) hit++;
				}
				file.functionTotals = totals(fields.get("FNF"), fields.get("FNH"));
				requireValue(file.functionTotals.found === groups.size && file.functionTotals.hit === hit);
				file.events = aliases;
				aliases = [];
				groups.clear();
				group = undefined;
			} else if (names.size || functions.size || fields.has("FNF") || fields.has("FNH")) {
				if (names.size !== functions.size) throw new Error("Incomplete function records.");
				file.functionTotals = totals(fields.get("FNF"), fields.get("FNH"), names.size ? functions : undefined);
				if (names.size) file.functions = functions;
			}
			if (branches.size || fields.has("BRF") || fields.has("BRH")) {
				const t = totals(fields.get("BRF"), fields.get("BRH"), branches.size ? branches : undefined);
				if (branches.size) file.branches = branches;
				else if (t.found) file.totals = { ...file.totals, branches: t };
				else file.branches = branches;
			}
			add(file);
			fields = new Map();
			lines = new Map();
			branches = new Map();
			functions = new Map();
			names = new Map();
			continue;
		}
		// DA dominates large reports. Parse it in one pass without splitting
		// every row or allocating its optional checksum when absent.
		if (row.startsWith("DA:")) {
			group = undefined;
			const match = /^DA:(\d+),(\d+)(?:,([A-Za-z0-9+/=]+))?$/.exec(row);
			requireValue(fields.has("SF") && match, "Invalid LCOV line.");
			const line = coordinate(Number(match[1]));
			put(lines, line, integer(Number(match[2])));
			if (match[3]) checksums.set(line, match[3]);
			continue;
		}
		const colon = row.indexOf(":");
		const rawKey = row.slice(0, colon);
		const key = rawKey === "KF" ? "SF" : rawKey;
		requireValue(key !== "TN" || !fields.has("SF"), "Unexpected testcase.");
		const value = row.slice(colon + 1);
		if (colon < 1 || (!fields.has("SF") && key !== "TN" && key !== "SF")) throw new Error("Invalid LCOV field order.");
		if (key !== "FNA") group = undefined;
		if (key === "FNL") {
			const parts = value.split(",");
			requireValue(parts.length === 2 || parts.length === 3);
			group = number(parts[0]);
			const start = { line: number(parts[1], true) };
			const end = parts.length === 3 ? { line: number(parts[2], true) } : undefined;
			requireValue(!end || end.line >= start.line);
			put(groups, group, { start, end, names: new Set<string>(), covered: false });
		} else if (key === "FNA") {
			const m = /^(\d+),(\d+),(.+)$/.exec(value);
			requireValue(m?.[3] && group !== undefined && number(m[1]) === group);
			const entry = groups.get(group);
			requireValue(entry && !entry.names.has(m[3]), "Duplicate LCOV alias.");
			entry.names.add(m[3]);
			const hits = number(m[2]);
			if (hits) entry.covered = true;
			aliases.push({ kind: "functions", start: entry.start, end: entry.end, id: String(group), type: m[3], hits });
		} else if (key === "BRDA") {
			const parts = value.split(",");
			if (parts.length !== 4) throw new Error("Invalid branch.");
			put(
				branches,
				[number(parts[0], true), number(parts[1]), number(parts[2])].join(","),
				parts[3] === "-" ? null : number(parts[3]),
			);
		} else if (key === "FN") {
			const match = /^(\d+),(?:(\d+),)?(.+)$/.exec(value);
			if (!match?.[3]) throw new Error("Invalid function.");
			const line = number(match[1], true);
			if (match[2] && number(match[2], true) < line) throw new Error("Invalid function range.");
			put(names, match[3], [line, match[2] ?? "", match[3]].join(","));
		} else if (key === "FNDA") {
			const comma = value.indexOf(",");
			const id = names.get(value.slice(comma + 1));
			if (!id || comma < 1) throw new Error("Unresolved function.");
			put(functions, id, number(value.slice(0, comma)));
		} else {
			if (!["TN", "VER", "SF", "FNF", "FNH", "BRF", "BRH", "LF", "LH"].includes(key))
				throw new Error("Unsupported LCOV field.");
			put(fields, key, value);
		}
	}
	if (fields.size) throw new Error("Incomplete LCOV report.");
}
