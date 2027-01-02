import { add, counter, type FileMetric, group, type Level, type Point, percent } from "./analytics.ts";
import { type Change, type Diff, originalLine, removed } from "./correspondence.ts";
import { type FileSelection, findingPage } from "./finding-page.ts";
export const advice = {
	"changed-uncovered": "Exercise the changed executable unit.",
	lost: "Recheck the previously covered behavior and its tests.",
	"newly-unmeasured": "Verify test selection and instrumentation for this source.",
	persistent: "Add a focused test for this persistent gap.",
	uncovered: "Exercise this executable unit.",
	unmeasured: "Check provider support and test scope.",
	incomparable: "Verify the mapping, instrumentation and execution scope.",
};
type Reason = keyof typeof advice;
export type Finding = {
	kind: Reason;
	path: string;
	previousPath?: string;
	previousLine?: number;
	before?: { hit: number; found: number };
	line?: number;
	end?: number;
	baseline: boolean | null;
	candidate: boolean | null;
	weight?: number;
	reason?: string;
	recommendation: string;
};
function bucket() {
	return {
		baseline: counter(),
		candidate: counter(),
		patch: counter(),
		comparable: counter(),
		lost: 0,
		recovered: 0,
		persistent: 0,
		introduced: 0,
		newlyCovered: 0,
		newlyUncovered: 0,
		removed: 0,
		unresolved: 0,
		measurementChanges: 0,
	};
}
type Counts = ReturnType<typeof bucket>;
function result(row: Counts, comparing: boolean) {
	const before = percent(row.baseline);
	const after = percent(row.candidate);
	const state = !comparing
		? "observation"
		: row.lost || row.newlyUncovered
			? "regression"
			: row.unresolved || row.measurementChanges || !row.comparable.found
				? "incomparable"
				: row.recovered || row.newlyCovered
					? "improvement"
					: "unchanged";
	return {
		...row,
		state,
		denominatorChange: comparing ? row.candidate.found - row.baseline.found : null,
		percentagePoints:
			comparing && before !== null && after !== null && !row.measurementChanges && !row.unresolved
				? after - before
				: null,
	};
}
function identify(p: Point, line = p.line) {
	return JSON.stringify([line, p.end && p.line ? p.end - p.line : undefined, p.key]);
}
const within = (s: string, path?: string) => !path || s === path || s.startsWith(path + "/");
export type AnalysisOptions = {
	filePage?: FileSelection;
	matched?: (point: Point, previous: Point) => void;
	level: Level;
	path?: string;
	limit: number;
	groupLimit?: number;
	offset: number;
};
export function compareFiles(
	next: Map<string, FileMetric>,
	previous: Map<string, FileMetric> | undefined,
	diff: Diff | undefined,
	reason: string | undefined,
	options: AnalysisOptions,
) {
	const { level, path, limit, offset } = options;
	const rows = new Map<string, Counts>();
	const all = bucket();
	const page = options.filePage && findingPage(options.filePage, diff);
	const findings = new Map<Reason, Finding[]>();
	let count = 0;
	function record(
		kind: Reason,
		file: FileMetric,
		change?: Change,
		p?: Point,
		baseline: boolean | null = null,
		why?: string,
	) {
		count++;
		const list = findings.get(kind) ?? [];
		const detail = page?.record(file.path, kind, p?.weight ?? 1);
		if (!detail && list.length >= limit + offset) return;
		const finding: Finding = {
			kind,
			path: file.path,
			previousPath: change?.type === "R" ? change.from : undefined,
			previousLine: baseline !== null && p?.line ? (originalLine(change, p.line, p.end) ?? undefined) : undefined,
			before: !p ? previous?.get(change?.from ?? file.path)?.total : undefined,
			line: p?.line,
			end: p?.end,
			weight: p?.weight,
			baseline,
			candidate: p ? p.hit : null,
			reason: why,
			recommendation: advice[kind],
		};
		if (detail) page?.details.push(finding);
		if (list.length >= limit + offset) return;
		list.push(finding);
		findings.set(kind, list);
	}
	const get = (f: FileMetric) => {
		const name = group(f, level);
		let row = rows.get(name);
		if (!row) {
			row = bucket();
			rows.set(name, row);
		}
		return row;
	};
	const priorChanges = new Map<string, Change>();
	const changes = diff?.changes ?? new Map<string, Change>();
	for (const change of changes.values()) if (change.type !== "A") priorChanges.set(change.from, change);
	const relevant = (file: string) => within(file, path);
	const patch = { files: 0, added: 0, modified: 0, deleted: 0, renamed: 0, binary: 0, unresolved: 0 };
	for (const c of changes.values()) {
		if (!relevant(c.path)) continue;
		patch.files++;
		if (c.binary) patch.binary++;
		if (c.type === "R") patch.renamed++;
		else if (c.type === "D") patch.deleted++;
		else if (c.type === "A") patch.added++;
		else patch.modified++;
		if ((!next.has(c.path) && c.type !== "D") || (c.type === "D" && (c.ambiguous || c.binary))) patch.unresolved++;
	}
	if (previous)
		for (const old of previous.values()) {
			const c = priorChanges.get(old.path);
			if (!relevant(c?.path ?? old.path)) continue;
			const target = c?.type === "D" ? undefined : next.get(c?.path ?? old.path);
			const row = get(target ?? old);
			if (old.total) add(row.baseline, old.total);
			if (!target && c?.type !== "D") {
				row.measurementChanges++;
				if (old.total?.found)
					record(
						"newly-unmeasured",
						{ ...old, path: c?.path ?? old.path },
						c,
						undefined,
						null,
						"missing-from-inventory",
					);
			}
			if (c && !reason && !c.ambiguous && !c.binary) {
				if (c.type === "D") row.removed += old.total?.found ?? 0;
				else for (const p of old.points) if (p.line && removed(c, p.line, p.end)) row.removed += p.weight;
			}
		}
	for (const file of next.values()) {
		const c = changes.get(file.path);
		if (!relevant(file.path)) continue;
		const row = get(file);
		const old = c?.type === "A" ? undefined : previous?.get(c?.from ?? file.path);
		if (file.total) add(row.candidate, file.total);
		const changed = !!c && (c.type === "A" || c.binary || c.ambiguous || c.hunks.length > 0);
		const invalid = c?.binary ? "binary" : c?.ambiguous ? "ambiguous-rename" : undefined;
		const unsupported = ["unsupported", "excluded"].includes(file.state);
		const unavailable = !file.total?.found || file.state === "conflict";
		const anonymous = !!file.total?.found && (!file.points.length || file.points.some((p) => !p.line));
		const missing = changed && (invalid || (file.state !== "excluded" && (unavailable || anonymous)));
		if (missing) {
			patch.unresolved++;
			row.unresolved++;
		}
		let cause = reason ?? invalid;
		if (previous && !cause) {
			if (!old && c?.type !== "A") cause = "inventory";
			else if (old) {
				if (file.pkg !== old.pkg || file.module !== old.module) cause = "boundary";
				else if (old.semantics !== file.semantics || (!changed && old.content !== file.content)) cause = "measurement";
				else if (!old.total?.found || unavailable) cause = old.state !== file.state ? "availability" : undefined;
				else if (!file.points.length || !old.points.length || (changed && anonymous)) cause = "no-unit-identity";
			}
		}
		if (cause && changed && !missing && file.state !== "excluded") {
			patch.unresolved++;
			row.unresolved++;
		}
		if (cause && previous && (!unsupported || old?.total)) row.measurementChanges++;
		if (unavailable) {
			if (old?.total?.found) record("newly-unmeasured", file, c, undefined, null, cause ?? file.state);
			else if (!unsupported) record("unmeasured", file, c, undefined, null, invalid ?? file.state);
			continue;
		}
		if (cause && old) record("incomparable", file, c, undefined, null, cause);
		if (!file.points.length && file.total && file.total.hit < file.total.found)
			record("uncovered", file, c, undefined, null, "summary-only");
		const lookup = new Map<string, Point>();
		if (old && !cause)
			for (const p of old.points) {
				const key = identify(p);
				if (lookup.has(key)) {
					cause = "ambiguous-unit";
					row.measurementChanges++;
					if (changed) patch.unresolved++;
					record("incomparable", file, c, undefined, null, cause);
					lookup.clear();
					break;
				}
				lookup.set(key, p);
			}
		for (const p of file.points) {
			const mapped = p.line ? originalLine(c, p.line, p.end) : undefined;
			if (p.unknown) {
				row.unresolved++;
				if (changed) patch.unresolved++;
				continue;
			}
			if (mapped === null && !cause) {
				add(row.patch, { found: p.weight, hit: p.hit ? p.weight : 0 });
				row.introduced += p.weight;
				if (p.hit) row.newlyCovered += p.weight;
				else row.newlyUncovered += p.weight;
				if (!p.hit) record("changed-uncovered", file, c, p);
				continue;
			}
			const key = identify(p, mapped ?? undefined);
			const prior = lookup.get(key);
			if (prior) lookup.delete(key);
			if (!prior || prior.unknown || prior.weight !== p.weight) {
				if (old && !cause) row.measurementChanges++;
				if (!p.hit) record("uncovered", file, c, p);
				continue;
			}
			page?.compared.add(file.path);
			options.matched?.(p, prior);
			add(row.comparable, { found: p.weight, hit: p.hit ? p.weight : 0 });
			if (prior.hit && !p.hit) {
				row.lost += p.weight;
				record("lost", file, c, p, true);
			} else if (!prior.hit && p.hit) row.recovered += p.weight;
			else if (!prior.hit) {
				row.persistent += p.weight;
				record("persistent", file, c, p, false);
			}
		}
		for (const p of lookup.values()) if (!p.line || !removed(c, p.line, p.end)) row.measurementChanges++;
	}
	for (const row of rows.values()) {
		for (const key of ["baseline", "candidate", "patch", "comparable"] as const) add(all[key], row[key]);
		for (const key of [
			"lost",
			"recovered",
			"persistent",
			"introduced",
			"newlyCovered",
			"newlyUncovered",
			"removed",
			"unresolved",
			"measurementChanges",
		] as const)
			all[key] += row[key];
	}
	const sorted = [...rows.keys()].sort();
	const selected = sorted
		.slice(offset, offset + (options.groupLimit ?? limit))
		.map((name) => ({ name, ...result(rows.get(name) ?? bucket(), !!previous) }));
	const prioritized = Object.keys(advice).flatMap((k) => findings.get(k as Reason) ?? []);
	return {
		totals: { ...result(all, !!previous), ...(reason ? { state: "incomparable", percentagePoints: null } : {}) },
		groupCount: rows.size,
		groups: selected,
		...(page && { filePage: page.result() }),
		findingCount: count,
		findings: prioritized.slice(offset, offset + limit),
		patch: diff
			? {
					...patch,
					removedUnitsAvailable: !!previous && !reason && !patch.unresolved,
					base: diff.base,
					candidate: diff.candidate,
					...all.patch,
					status: reason
						? "unresolved"
						: !patch.files
							? "empty"
							: patch.unresolved
								? "unresolved"
								: all.patch.found
									? "measured"
									: "non-executable",
					percent: reason || patch.unresolved ? null : percent(all.patch),
				}
			: undefined,
	};
}
