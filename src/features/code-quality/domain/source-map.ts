import { requireValue as check, parseJson, type Units } from "./readers/model.ts";
import { canonicalPath } from "./source-path.ts";

// The public Node SourceMap lookup returns a nearest point. For line coverage
// we must inspect *every* segment (including unmapped spans) before attributing
// a hit. Decode only flat v3 mappings, never resolve a source URL.
const digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function decode(segment: string) {
	const fields: number[] = [];
	let n = 0;
	let scale = 1;
	for (const c of segment) {
		const digit = digits.indexOf(c);
		check(digit >= 0 && scale <= 2 ** 30, "Invalid source map VLQ.");
		n += (digit & 31) * scale;
		if (digit & 32) scale *= 32;
		else {
			check(n <= 0xffffffff && n !== 1 && fields.length < 5, "Invalid source map delta.");
			fields.push(n % 2 ? -(n - 1) / 2 : n / 2);
			n = 0;
			scale = 1;
		}
	}
	check(scale === 1 && (fields.length === 4 || fields.length === 5), "Unmapped or incomplete segment.");
	return fields;
}
export function mapLines(
	file: Units,
	generated: string,
	code: string,
	text: string,
	originals: Map<string, string>,
	budget: { segments: number },
) {
	if (
		!file.lines.size ||
		file.functions ||
		file.branches ||
		file.excludedLines?.length ||
		file.events?.length ||
		file.totals ||
		file.functionTotals?.found ||
		file.checksums?.size
	)
		throw new Error("Require line-only coverage for v3 mapping.");
	const m = parseJson(text);
	check(
		m.version === 3 &&
			!Object.hasOwn(m, "sections") &&
			typeof m.mappings === "string" &&
			(m.file === undefined || m.file === generated) &&
			(m.sourceRoot === undefined || typeof m.sourceRoot === "string") &&
			Array.isArray(m.names) &&
			m.names.every((n) => typeof n === "string") &&
			Array.isArray(m.sources) &&
			m.sources.length > 0 &&
			m.sources.length <= 1024 &&
			m.sources.length === originals.size,
		"Invalid source map header or generated file.",
	);
	const embedded = m.sourcesContent;
	check(embedded === undefined || (Array.isArray(embedded) && embedded.length === m.sources.length));
	const seen = new Set<string>();
	const split = /\r\n|\n|\r/;
	let count = 0;
	function splitRows(input: string) {
		for (const _ of input.matchAll(/\r\n|\n|\r/g)) check(++count <= 500000, "Source map line limit.", "resource-limit");
		return input.split(split);
	}
	const sources = m.sources.map((name, i) => {
		check(typeof name === "string");
		const path = canonicalPath((m.sourceRoot ? String(m.sourceRoot).replace(/\/?$/, "/") : "") + name);
		const original = originals.get(path);
		check(
			original !== undefined &&
				!seen.has(path) &&
				(!Array.isArray(embedded) || embedded[i] === null || embedded[i] === original),
			"Stale or ambiguous source map input.",
		);
		seen.add(path);
		return { path, rows: splitRows(original) };
	});
	const generatedRows = splitRows(code);
	const mapped = new Map<string, Units>();
	let index = 0;
	let line = 0;
	let column = 0;
	let name = 0;
	let matched = 0;
	const rows = m.mappings.split(";");
	check(rows.length <= generatedRows.length + 1, "Source map exceeds generated file.");
	for (const [row, entries] of rows.entries()) {
		if (!entries) continue;
		const hits = file.lines.get(row + 1);
		const output = generatedRows[row];
		let at = 0;
		let first = true;
		let target: Units | undefined;
		let to = 0;
		for (const segment of entries.split(",")) {
			check(--budget.segments >= 0, "Source map expansion limit.", "resource-limit");
			const [delta = 0, s = 0, l = 0, c = 0, id] = decode(segment);
			at += delta;
			check(
				(first ? delta >= 0 : delta > 0) && output !== undefined && at <= output.length,
				"Invalid generated coordinate.",
			);
			if (first && hits !== undefined) check(at === 0, "Incomplete generated line mapping.");
			first = false;
			index += s;
			line += l;
			column += c;
			if (id !== undefined) {
				name += id;
				check(name >= 0 && name < m.names.length);
			}
			const source = sources[index];
			const original = source?.rows[line];
			check(
				source && original !== undefined && column >= 0 && column <= original.length,
				"Invalid original coordinate.",
			);
			if (hits === undefined) continue;
			check(!target || (target.path === source.path && to === line + 1), "Ambiguous generated line.");
			target = mapped.get(source.path) ?? { path: source.path, lines: new Map(), lineSemantics: "binary" };
			mapped.set(source.path, target);
			to = line + 1;
		}
		if (target) {
			target.lines.set(to, Boolean(hits || target.lines.get(to)));
			matched++;
		}
	}
	check(matched === file.lines.size, "Incomplete generated coverage mapping.");
	return [...mapped.values()];
}
