import { SaxesParser } from "saxes";
import { count } from "./reports.ts";

// Native units stay distinct. null means a branch never evaluated.
export type Units = {
	path: string;
	lines: Map<number, number>;
	branches?: Map<string, number | null>;
	functions?: Map<string, number>;
	functionTotals?: { found: number; hit: number };
};
export const maxReportBytes = 64 * 1024 * 1024;
function number(text: string | undefined, positive = false) {
	if (!text || !/^\d+$/.test(text) || (positive && (!Number(text) || Number(text) > 2147483647)))
		throw new Error("Invalid coverage count or location.");
	return count(Number(text));
}
function put<K, V>(map: Map<K, V>, key: K, value: V) {
	if (map.has(key)) throw new Error("Duplicate executable identity.");
	map.set(key, value);
}
function totals(found: string | undefined, hit: string | undefined, units?: Map<unknown, number | null>) {
	const n = number(found);
	const h = number(hit);
	if (h > n || (units && (n !== units.size || h !== [...units.values()].filter(Boolean).length)))
		throw new Error("Inconsistent coverage totals.");
	return { found: n, hit: h };
}
function lcov(text: string, add: (file: Units) => void) {
	let fields = new Map<string, string>();
	let lines = new Map<number, number>();
	let branches = new Map<string, number | null>();
	let functions = new Map<string, number>();
	let names = new Map<string, string>();
	let rows = 0;
	for (const matched of text.matchAll(/[^\n]+/g)) {
		if (++rows > 2500000 || matched[0].length > 65536) throw new Error("LCOV resource limit exceeded.");
		const row = matched[0].replace(/\r$/, "");
		if (!row) continue;
		if (row === "end_of_record") {
			const path = fields.get("SF");
			if (!path) throw new Error("Missing LCOV source.");
			totals(fields.get("LF"), fields.get("LH"), lines);
			const file: Units = { path, lines };
			if (names.size || functions.size || fields.has("FNF") || fields.has("FNH")) {
				if (names.size !== functions.size) throw new Error("Incomplete function records.");
				file.functionTotals = totals(fields.get("FNF"), fields.get("FNH"), names.size ? functions : undefined);
				if (names.size) file.functions = functions;
			}
			if (branches.size || fields.has("BRF") || fields.has("BRH")) {
				totals(fields.get("BRF"), fields.get("BRH"), branches);
				file.branches = branches;
			}
			add(file);
			fields = new Map();
			lines = new Map();
			branches = new Map();
			functions = new Map();
			names = new Map();
			continue;
		}
		const colon = row.indexOf(":");
		const key = row.slice(0, colon);
		const value = row.slice(colon + 1);
		if (colon < 1 || (!fields.has("SF") && key !== "TN" && key !== "SF")) throw new Error("Invalid LCOV field order.");
		if (key === "DA") {
			const parts = value.split(",");
			if (parts.length !== 2 && !(parts.length === 3 && /^[A-Za-z0-9+/=]+$/.test(parts[2] ?? "")))
				throw new Error("Invalid LCOV line.");
			put(lines, number(parts[0], true), number(parts[1]));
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
			if (!["TN", "SF", "FNF", "FNH", "BRF", "BRH", "LF", "LH"].includes(key))
				throw new Error("Unsupported LCOV field " + key.slice(0, 30));
			put(fields, key, value);
		}
	}
	if (fields.size) throw new Error("Incomplete LCOV report.");
}

// Cobertura's class-level lines are authoritative. Method views overlap them.
// Accept only the line profile. An aggregate condition rate has no branch IDs.
function cobertura(text: string, add: (file: Units) => void) {
	const parser = new SaxesParser();
	const parents: Record<string, string[]> = {
		coverage: [""],
		sources: ["coverage"],
		source: ["sources"],
		packages: ["coverage"],
		package: ["packages"],
		classes: ["package"],
		class: ["classes"],
		methods: ["class"],
		method: ["methods"],
		lines: ["class", "method"],
		line: ["lines"],
	};
	const stack: string[] = [];
	let file: Units | undefined;
	let attrs: Record<string, string> = {};
	let n = 0;
	let h = 0;
	let origin = "";
	let hasLines = false;
	let sourceSeen = false;
	const invalid = (): never => {
		throw new Error("Invalid or unsupported Cobertura structure or metric.");
	};
	parser.on("doctype", invalid);
	let elements = 0;
	parser.on("opentag", ({ name, attributes: a }) => {
		if (++elements > 2500000) invalid();
		const parent = stack.at(-1) ?? "";
		if (!Object.hasOwn(parents, name) || !parents[name]?.includes(parent)) invalid();
		if (name === "coverage") {
			attrs = a;
			if (
				(a["branches-valid"] !== undefined || a["branches-covered"] !== undefined) &&
				(number(a["branches-valid"]) || number(a["branches-covered"]))
			)
				invalid();
		}
		if (name === "source") {
			if (sourceSeen) invalid();
			sourceSeen = true;
		}
		if (name === "class") {
			if (!a.filename) invalid();
			file = { path: a.filename ?? "", lines: new Map() };
			hasLines = false;
		}
		if (name === "lines" && parent === "class") {
			if (hasLines) invalid();
			hasLines = true;
		}
		if (name === "line") {
			if ((a.branch !== undefined && a.branch !== "false") || a["condition-coverage"] !== undefined) invalid();
			const line = number(a.number, true);
			const hits = number(a.hits);
			if (stack.at(-2) === "class" && file) {
				put(file.lines, line, hits);
				n++;
				if (hits) h++;
			}
		}
		stack.push(name);
	});
	parser.on("text", (s) => {
		if (stack.at(-1) === "source") origin += s;
		else if (s.trim()) invalid();
	});
	parser.on("cdata", invalid);
	parser.on("closetag", () => {
		if (stack.pop() === "class" && file) {
			if (!hasLines) invalid();
			if (origin.trim() && origin.trim() !== ".") {
				if (/^(?:[\\/]|[a-z]:)/i.test(file.path)) invalid();
				file.path = origin.trim().replace(/[\\/]+$/, "") + "/" + file.path;
			}
			add(file);
			file = undefined;
		}
	});
	parser.write(text).close();
	if (number(attrs["lines-valid"]) !== n || number(attrs["lines-covered"]) !== h) invalid();
}
const readers = { lcov, cobertura };
export type ReportFormat = keyof typeof readers;
export function readCoverage(format: ReportFormat, text: string) {
	if (!Object.hasOwn(readers, format)) throw new Error("Unsupported report format.");
	if (Buffer.byteLength(text) > maxReportBytes || text.includes("\0"))
		throw new Error("Invalid or oversized coverage report.");
	const files: Units[] = [];
	let remaining = 2_000_000;
	const seen = new Set<string>();
	readers[format](text, (file) => {
		if (!file.path.trim() || /[\r\n]/.test(file.path) || file.path.length > 4096 || seen.has(file.path))
			throw new Error("Invalid or duplicate coverage source.");
		seen.add(file.path);
		remaining -= file.lines.size + (file.branches?.size ?? 0) + (file.functions?.size ?? 0);
		if (remaining < 0 || files.length >= 50000) throw new Error("Coverage record limit exceeded.");
		files.push(file);
	});
	if (!files.length) throw new Error("Empty coverage report.");
	return files;
}

// A native counter beyond the original source cannot be verified.
export function validateLocations(file: Units, code: string) {
	const length = code.split(/\r\n|\r|\n/).length;
	const check = (line: number) => {
		if (line > length) throw new Error("Coverage location exceeds source length: " + file.path);
	};
	for (const line of file.lines.keys()) check(line);
	for (const id of file.branches?.keys() ?? []) check(Number(id.split(",", 1)[0]));
	for (const id of file.functions?.keys() ?? []) {
		const [first, last] = id.split(",", 2);
		check(Number(first));
		if (last) check(Number(last));
	}
}
