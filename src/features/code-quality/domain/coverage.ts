import { realpathSync, statSync } from "node:fs";
import { relative, resolve, sep, win32 } from "node:path";
import { isWithin } from "../../../shared/path-within.ts";
import { count } from "./reports.ts";

type Lines = Map<number, boolean>;
export type LineMap = Map<string, Lines>;

// Temporary modules loaded by fixtures are outside the project denominator.
// An unresolved path within the project is a different, blocking condition.
export function outsideCheckout(root: string, path: string) {
	if (sep === "/" && win32.isAbsolute(path) && !path.startsWith("/")) return false;
	const target = resolve(root, path.replaceAll("\\", "/"));
	return !!relative(root, target) && !isWithin(root, target);
}

function source(root: string, path: string) {
	if (!path.trim() || path.includes("\0")) throw new Error("Invalid LCOV path.");
	const target = resolve(root, path.replaceAll("\\", "/"));
	if (!isWithin(root, target) || (sep === "/" && win32.isAbsolute(path) && !path.startsWith("/"))) return;
	try {
		const physical = realpathSync.native(target);
		if (!isWithin(root, physical) || relative(target, physical) || !statSync(physical).isFile()) return;
		return relative(root, physical).split(sep).join("/");
	} catch {
		return;
	}
}

function number(text: string | undefined) {
	if (!text || !/^\d+$/.test(text)) throw new Error("Invalid LCOV count.");
	return count(Number(text));
}

export function coverageReport(lcov: string, root = process.cwd(), records: LineMap = new Map()) {
	const files: { path: string; lines: number; covered: number }[] = [];
	const excluded: string[] = [];
	const seen = new Set<string>();
	if (!lcov.trimEnd().endsWith("end_of_record")) throw new Error("Incomplete LCOV report.");
	for (const block of lcov.trim().split(/^end_of_record\r?$/m)) {
		if (!block.trim()) continue;
		const lines: Lines = new Map();
		const fields = new Map<string, string>();
		for (const row of block.split(/\r?\n/)) {
			if (!row) continue;
			const colon = row.indexOf(":");
			const key = row.slice(0, colon);
			const value = row.slice(colon + 1);
			if (key === "DA") {
				const parts = value.split(",");
				const line = number(parts[0]);
				if (parts.length !== 2 || !line || lines.has(line)) throw new Error("Invalid or duplicate LCOV line.");
				lines.set(line, number(parts[1]) > 0);
			} else {
				if (colon < 1 || !["TN", "SF", "FNF", "FNH", "LF", "LH"].includes(key) || fields.has(key))
					throw new Error("Invalid or duplicate LCOV field.");
				fields.set(key, value);
			}
		}
		const path = fields.get("SF");
		if (!path) throw new Error("Missing LCOV source.");
		if ((fields.has("FNF") || fields.has("FNH")) && number(fields.get("FNH")) > number(fields.get("FNF")))
			throw new Error("Inconsistent function totals.");
		const covered = [...lines.values()].filter(Boolean).length;
		if (number(fields.get("LF")) !== lines.size || number(fields.get("LH")) !== covered)
			throw new Error("Inconsistent LCOV totals.");
		const id = source(root, path);
		const key = id ?? resolve(root, path.replaceAll("\\", "/"));
		if (seen.has(key)) throw new Error("Duplicate LCOV source.");
		seen.add(key);
		if (id) {
			records.set(id, lines);
			files.push({ path: id, lines: lines.size, covered });
		} else excluded.push(path);
	}
	if (!seen.size) throw new Error("Empty LCOV report.");
	return { lcov, files, excluded };
}

// Combine hits only inside one verified run, and only for identical executable line sets.
export function compatibleLines(passes: LineMap[]) {
	const merged: LineMap = new Map();
	const incompatible = new Set<string>();
	for (const pass of passes)
		for (const [path, lines] of pass) {
			if (incompatible.has(path)) continue;
			const prior = merged.get(path);
			if (!prior) {
				merged.set(path, new Map(lines));
				continue;
			}
			if (prior.size !== lines.size || [...lines.keys()].some((line) => !prior.has(line))) {
				merged.delete(path);
				incompatible.add(path);
				continue;
			}
			for (const [line, hit] of lines) if (hit) prior.set(line, true);
		}
	return { merged, incompatible: [...incompatible].sort() };
}

export function unionLines(passes: LineMap[]) {
	const { merged, incompatible } = compatibleLines(passes);
	if (!incompatible.length) return merged;
}

export function lineSummary(merged: LineMap) {
	return Array.from(merged, ([path, lines]) => ({
		path,
		lines: lines.size,
		covered: [...lines.values()].filter(Boolean).length,
	}));
}

export function mergeLines(passes: LineMap[]) {
	const merged = unionLines(passes);
	return merged && lineSummary(merged);
}
