import { bounded, decimal, type Emit, integer, put, range, requireValue, type Units } from "./model.ts";
export function go(text: string, add: Emit) {
	const files = new Map<string, Units>();
	const seen = new Set<string>();
	let mode: string | undefined;
	let rows = 0;
	for (const [line] of text.matchAll(/[^\r\n]+/g)) {
		bounded(++rows <= 500001 && line.length <= 65536);
		if (!mode) {
			mode = /^mode: (set|count|atomic)$/.exec(line)?.[1];
			requireValue(mode, "Unsupported Go mode.", "schema");
			continue;
		}
		const m = /^(.+):(\d+)\.(\d+),(\d+)\.(\d+) (\d+) (\d+)$/.exec(line);
		requireValue(m?.[1], "Invalid Go block.", "parse");
		const path = m[1];
		const start = { line: decimal(m[2], true), column: decimal(m[3], true) };
		const end = { line: decimal(m[4], true), column: decimal(m[5], true) };
		const weight = decimal(m[6]);
		const hits = decimal(m[7]);
		requireValue(mode !== "set" || hits <= 1);
		requireValue(start.line !== end.line || start.column < end.column);
		const key = JSON.stringify([path, start, end]);
		requireValue(!seen.has(key), "Duplicate Go range.");
		seen.add(key);
		let f = files.get(path);
		if (!f) {
			f = {
				path,
				mode,
				columns: "byte-one",
				lines: new Map(),
				events: [],
				totals: { statements: { found: 0, hit: 0 }, blocks: { found: 0, hit: 0 } },
			};
			put(files, path, f);
			bounded(files.size <= 50000);
		}
		f.events?.push({ kind: "blocks", ...range(start, end), weight, hits });
		for (const [unit, n] of [
			["statements", weight],
			["blocks", 1],
		] as const) {
			const t = f.totals?.[unit];
			if (t) {
				t.found = integer(t.found + n);
				if (hits) t.hit += n;
			}
		}
	}
	for (const f of files.values()) add(f);
	return "profile";
}
