import { cobertura } from "./readers/cobertura.ts";
import { go } from "./readers/go.ts";
import { istanbul } from "./readers/istanbul.ts";
import { jacoco } from "./readers/jacoco.ts";
import { lcov } from "./readers/lcov.ts";
import { llvm } from "./readers/llvm.ts";
import {
	bounded,
	type Charge,
	type Emit,
	maxReportBytes,
	modelVersion,
	parseJson,
	ReportError,
	requireValue,
	string,
	stringBudget,
	type Units,
} from "./readers/model.ts";
import { python } from "./readers/python.ts";

export { maxReportBytes, modelVersion, ReportError, type Units };

// Detection only inspects the bounded header or top-level JSON keys. A
// selected reader still validates the complete document and its schema.
function jsonReader<T>(parse: (input: Record<string, unknown>, add: Emit, charge: Charge) => T) {
	return (_: string, add: Emit, charge: Charge, json?: Record<string, unknown>) => {
		requireValue(json, "Expected JSON.", "schema");
		return parse(json, add, charge);
	};
}
export const readers = {
	lcov: {
		versions: ["tracefile"],
		metrics: ["lines", "branches", "functions"],
		matches: (s: string) => /^(?:#[^\n]*\n[ \t\r]*)*(?:TN|SF|KF):/.test(s),
		read: lcov,
	},
	cobertura: {
		versions: ["04"],
		metrics: ["lines", "conditions", "branches"],
		matches: (s: string) => /^<coverage[\s>]/.test(s),
		read: cobertura,
	},
	jacoco: {
		versions: ["1.1"],
		metrics: ["lines", "instructions", "branches", "methods", "classes", "complexity"],
		matches: (s: string) => /^<report[\s>]/.test(s),
		read: jacoco,
	},
	go: {
		versions: ["profile"],
		metrics: ["blocks", "statements"],
		matches: (s: string) => s.startsWith("mode:"),
		read: go,
	},
	istanbul: {
		versions: ["file-map"],
		metrics: ["statements", "functions", "branches", "lines"],
		matches: (_: string, j?: Record<string, unknown>) =>
			!!j &&
			Object.values(j)
				.slice(0, 16)
				.some((v) => v && typeof v === "object" && Object.hasOwn(v, "statementMap")),
		read: jsonReader(istanbul),
	},
	"coverage.py": {
		versions: ["2", "3"],
		metrics: ["lines", "arcs"],
		matches: (_: string, j?: Record<string, unknown>) => !!j && Object.hasOwn(j, "meta") && Object.hasOwn(j, "files"),
		read: jsonReader(python),
	},
	llvm: {
		versions: ["2.0.0", "2.0.1", "3.0.0", "3.1.0"],
		metrics: ["regions", "segments", "functions", "branches", "lines", "instantiations"],
		matches: (_: string, j?: Record<string, unknown>) => j?.type === "llvm.coverage.json.export",
		read: jsonReader(llvm),
	},
} as const;
export type ReportFormat = keyof typeof readers;
export function reportBudget() {
	return { files: 50000, units: 2000000, charge: stringBudget() };
}
export function parseCoverage(selection: ReportFormat | "auto", text: string, budget = reportBudget()) {
	requireValue(Buffer.byteLength(text) <= maxReportBytes, "Invalid or oversized coverage report.", "resource-limit");
	requireValue(!text.includes("\0"), "Invalid report encoding.", "encoding");
	const body = text.replace(/^\uFEFF/, "");
	const prefix = body.slice(0, 16384).trimStart();
	const json = prefix.startsWith("{") ? parseJson(body) : undefined;
	const probe = prefix.replace(/^<\?xml[^>]*>\s*/, "").replace(/^<!DOCTYPE[^>]*>\s*/, "");
	const choices = (Object.keys(readers) as ReportFormat[]).filter((k) => readers[k].matches(probe, json));
	const format = choices[0];
	requireValue(format && choices.length === 1, "Ambiguous or unsupported report format.", "detection");
	requireValue(selection === "auto" || selection === format, "Conflicting report format.", "detection");
	const files: Units[] = [];
	const seen = new Set<string>();
	const add: Emit = (file) => {
		const path = string(file.path);
		requireValue(path.trim() && !seen.has(path), "Invalid or duplicate coverage source.");
		seen.add(path);
		budget.files--;
		budget.units -=
			file.lines.size +
			(file.branches?.size ?? 0) +
			(file.functions?.size ?? 0) +
			(file.events?.length ?? 0) +
			(file.excludedLines?.length ?? 0);
		bounded(budget.files >= 0 && budget.units >= 0);
		files.push(file);
	};
	try {
		const reader = readers[format];
		const version = reader.read(body, add, budget.charge, json);
		const reportVersion = version ?? reader.versions[0];
		requireValue(
			(reader.versions as readonly string[]).includes(reportVersion),
			"Unsupported report version.",
			"schema",
		);
		requireValue(files.length, "Empty coverage report.");
		return { format, modelVersion, reportVersion, files };
	} catch (error) {
		if (error instanceof ReportError) throw error;
		throw new ReportError(
			"semantic",
			error instanceof Error &&
				(error.message === "Incomplete LCOV report." || error.message === "Invalid report count.")
				? error.message
				: "Invalid coverage counters or structure.",
		);
	}
}
export function readCoverage(format: ReportFormat | "auto", text: string) {
	return parseCoverage(format, text).files;
}
// A native counter beyond the original source cannot be verified.
export function validateLocations(file: Units, code: string) {
	const widths = new Map<number, number>();
	let length = 1;
	for (const _ of code.matchAll(/\r\n|\r|\n/g)) length++;
	if (file.columns) {
		for (const e of file.events ?? [])
			for (const p of [e.start, e.end, e.decl?.start, e.decl?.end]) if (p) widths.set(p.line, 0);
		let first = 0;
		let row = 1;
		for (const match of code.matchAll(/\r\n|\r|\n|$/g)) {
			if (widths.has(row))
				widths.set(
					row,
					file.columns === "byte-one" ? Buffer.byteLength(code.slice(first, match.index)) + 1 : match.index - first,
				);
			first = match.index + match[0].length;
			row++;
		}
	}
	for (const e of file.events ?? []) {
		for (const p of [e.start, e.end, e.decl?.start, e.decl?.end])
			if (p) {
				check(p.line);
				if (p.column !== undefined && file.columns)
					requireValue(p.column <= (widths.get(p.line) ?? 0), "Column outside source.");
			}
		if (e.target) check(Math.abs(e.target));
	}
	for (const line of file.excludedLines ?? []) check(line);
	function check(line: number) {
		if (line > length) throw new Error("Coverage location exceeds source length.");
	}
	for (const line of file.lines.keys()) check(line);
	for (const id of file.branches?.keys() ?? []) check(Number(id.split(",", 1)[0]));
	for (const id of file.functions?.keys() ?? []) {
		const [first, last] = id.split(",", 2);
		check(Number(first));
		if (last) check(Number(last));
	}
}
