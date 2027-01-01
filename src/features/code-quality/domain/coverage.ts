import { readFileSync, realpathSync, statSync } from "node:fs";
import { relative, resolve, sep, win32 } from "node:path";
import { isWithin } from "../../../shared/path-within.ts";
import { readCoverage, type Units, validateLocations } from "./coverage-readers.ts";

import { pathResolver } from "./source-path.ts";

type Lines = Map<number, boolean>;
export type LineMap = Map<string, Lines>;

// Temporary modules loaded by fixtures are outside the project denominator.
// An unresolved path within the project is a different, blocking condition.
export function outsideCheckout(root: string, path: string) {
	if (sep === "/" && win32.isAbsolute(path) && !path.startsWith("/")) return false;
	const target = resolve(root, path.replaceAll("\\", "/"));
	return !!relative(root, target) && !isWithin(root, target);
}

export function source(root: string, path: string) {
	if (!path.trim() || path.includes("\0")) throw new Error("Invalid LCOV path.");
	if (/^[a-z]:($|[^\\/])/i.test(path)) throw new Error("Drive-relative coverage path.");
	if (outsideCheckout(root, path)) return;
	if (sep === "/" && win32.isAbsolute(path) && !path.startsWith("/")) throw new Error("Foreign native coverage path.");
	const normalized = pathResolver(root)(resolve(root, path.replaceAll("\\", "/")));
	if (path.replaceAll("\\", "/").split("/").includes("..")) throw new Error("Unsafe coverage traversal.");
	const target = resolve(root, normalized.path);
	if (!isWithin(root, target)) return;
	try {
		const physical = realpathSync.native(target);
		if (!isWithin(root, physical) || relative(target, physical) || !statSync(physical).isFile()) return;
		return relative(root, physical).split(sep).join("/");
	} catch {
		return;
	}
}

export function coverageReport(
	lcov: string,
	root = process.cwd(),
	records: LineMap = new Map(),
	locations?: (file: Units, path: string) => void,
) {
	const files: { path: string; lines: number; covered: number }[] = [];
	const excluded: string[] = [];
	const seen = new Set<string>();
	for (const file of readCoverage("lcov", lcov)) {
		if (file.totals?.lines?.found || (!file.lines.size && !file.totals?.lines))
			throw new Error("Native execution requires identifiable LCOV lines.");
		const path = file.path;
		const lines: Lines = new Map([...file.lines].map(([line, hits]) => [line, Boolean(hits)]));
		const covered = [...lines.values()].filter(Boolean).length;
		const id = source(root, path);
		const key = id ?? resolve(root, path.replaceAll("\\", "/"));
		if (seen.has(key)) throw new Error("Duplicate LCOV source.");
		seen.add(key);
		if (id) {
			const path = resolve(root, id);
			if (statSync(path).size > 16 * 1024 * 1024) throw new Error("Source exceeds validation limit.");
			if (locations) locations(file, path);
			else validateLocations(file, readFileSync(path, "utf8"));
			records.set(id, lines);
			files.push({ path: id, lines: lines.size, covered });
		} else excluded.push(path);
	}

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
