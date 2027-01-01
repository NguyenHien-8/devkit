import { count } from "../reports.ts";
export const modelVersion = 1;
export const maxReportBytes = 64 * 1024 * 1024;
export type Total = { found: number; hit: number };
export type Metric =
	| "lines"
	| "functions"
	| "branches"
	| "statements"
	| "instructions"
	| "methods"
	| "regions"
	| "blocks"
	| "arcs"
	| "segments"
	| "conditions"
	| "classes"
	| "complexity"
	| "instantiations"
	| "mcdc";
export type Point = { line: number; column?: number };
export type Event = {
	kind: Metric;
	id?: string;
	start?: Point;
	end?: Point;
	decl?: { start: Point; end: Point };
	hits?: number | null;
	covered?: boolean;
	weight?: number;
	target?: number;
	type?: string;
	totals?: Partial<Record<Metric, Total>>;
	flags?: boolean[];
	percent?: number;
	missed?: string;
};
// Numbers are observed counts. A boolean is only a hit observation.
export type Units = {
	path: string;
	sourceVersion?: string;
	testName?: string;
	lines: Map<number, number | boolean>;
	checksums?: Map<number, string>;
	excludedLines?: number[];
	branches?: Map<string, number | null>;
	functions?: Map<string, number>;
	functionTotals?: Total;
	events?: Event[];
	totals?: Partial<Record<Metric, Total>>;
	mode?: string;
	columns?: "utf16-zero" | "byte-one";
	lineSemantics?: "binary" | "statement-start-max" | "instruction-presence";
};
export type Emit = (file: Units) => void;
export type Category = "encoding" | "detection" | "schema" | "parse" | "resource-limit" | "semantic";
export class ReportError extends Error {
	constructor(
		readonly category: Category,
		detail: string,
	) {
		super("Coverage " + category + " error. " + detail);
	}
}
export function requireValue(
	value: unknown,
	message = "Inconsistent coverage data.",
	category: Category = "semantic",
): asserts value {
	if (!value) throw new ReportError(category, message);
}
export function integer(n: unknown) {
	return count(n);
}
export function coordinate(n: unknown, zero = false) {
	const v = integer(n);
	requireValue((zero || v > 0) && v <= 2147483647, "Invalid source coordinate.");
	return v;
}
export function decimal(s: string | undefined, positive = false) {
	requireValue(s && /^\d+$/.test(s), "Invalid decimal counter.");
	return positive ? coordinate(Number(s)) : integer(Number(s));
}
export function put<K, V>(map: Map<K, V>, key: K, value: V) {
	requireValue(!map.has(key), "Duplicate executable identity.");
	map.set(key, value);
}
export function total(found: unknown, hit: unknown): Total {
	const f = integer(found);
	const h = integer(hit);
	requireValue(h <= f, "Inconsistent coverage totals.");
	return { found: f, hit: h };
}
export function checkTotal(t: Total, found: number, hit: number) {
	requireValue(t.found === found && t.hit === hit, "Inconsistent coverage totals.");
}
export function range(start: Point, end: Point) {
	requireValue(
		start.line < end.line || (start.line === end.line && (start.column ?? 0) <= (end.column ?? 0)),
		"Reversed range.",
	);
	return { start, end };
}
export function string(value: unknown) {
	requireValue(
		typeof value === "string" && value.length && value.length <= 4096 && !/[\0\r\n]/.test(value),
		"Invalid coverage identifier.",
		"schema",
	);
	return value;
}
export function object(value: unknown): Record<string, unknown> {
	requireValue(value && typeof value === "object" && !Array.isArray(value), "Expected an object.", "schema");
	return value as Record<string, unknown>;
}
export function array(value: unknown): unknown[] {
	requireValue(Array.isArray(value), "Expected an array.", "schema");
	return value;
}
export type Charge = (size: number) => void;
export function stringBudget() {
	let left = 16 * 1024 * 1024;
	return (size: number) => {
		left -= size;
		bounded(left >= 0);
	};
}
export function bounded(value: boolean) {
	requireValue(value, "Coverage resource limit exceeded.", "resource-limit");
}

// Bound nesting, strings and collection sizes before materializing JSON. JSON.parse
// alone silently overwrites duplicate keys, including escaped aliases.
export function parseJson(text: string) {
	const stack: (Set<string> | undefined)[] = [];
	let tokens = 0;
	try {
		for (let i = 0; i < text.length; i++) {
			const c = text[i];
			if (c === "{" || c === "[") {
				stack.push(c === "{" ? new Set() : undefined);
				bounded(stack.length <= 64);
			} else if (c === "}" || c === "]") stack.pop();
			else if (c === '"') {
				const start = i;
				while (++i < text.length && text[i] !== '"') {
					if (text[i] === "\\") i++;
					bounded(i - start <= 65536);
				}
				const keys = stack.at(-1);
				if (keys) {
					let j = i + 1;
					while (j < text.length && /\s/.test(text[j] ?? "")) j++;
					if (text[j] === ":") {
						bounded(i - start <= 4097 && keys.size < 100000);
						const key = JSON.parse(text.slice(start, i + 1));
						requireValue(!keys.has(key), "Duplicate JSON member.", "schema");
						keys.add(key);
					}
				}
			} else if (c !== ",") continue;
			bounded(++tokens <= 2000000);
		}
		return object(JSON.parse(text));
	} catch (error) {
		if (error instanceof ReportError) throw error;
		throw new ReportError("parse", "Invalid JSON.");
	}
}
