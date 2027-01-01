import { compatibleLines, type LineMap } from "./coverage.ts";
import { modelVersion, type ReportFormat, type Units } from "./coverage-readers.ts";
import { coverageInventory, moduleTotals, type Source } from "./inventory.ts";

export type Campaign = { owner: string; repository: string; revision: string; campaign: string; expected: string[] };
export type Origin = Omit<Campaign, "expected"> & {
	scope: string;
	provider: string;
	version: string;
	format: ReportFormat;
	reportVersion?: string;
	modelVersion?: number;
	platform: string;
	packageRoot: string;
	digest: string;
};
export type Measurement = { origin: Origin; files: (Units & { content: string })[] };

function mergeUnits<T>(left: Map<T, number | null>, right: Map<T, number | null>) {
	if (left.size !== right.size) return false;
	for (const [key, hits] of right) {
		if (!left.has(key)) return false;
		if (hits !== null) left.set(key, Math.max(left.get(key) ?? 0, hits));
	}
	return true;
}
function measured(f: Units) {
	return Boolean(
		f.lines.size ||
			f.functions?.size ||
			f.branches?.size ||
			f.functionTotals?.found ||
			Object.values(f.totals ?? {}).some((t) => t.found) ||
			f.events?.some((e) => typeof e.hits === "number" || e.covered !== undefined),
	);
}
function byId([a]: [string, unknown], [b]: [string, unknown]) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function dimension(values?: Map<string, number | null>) {
	return values && { found: values.size, hit: [...values.values()].filter(Boolean).length };
}
export function aggregateCoverage(campaign: Campaign, inventory: Source[], parts: Measurement[]) {
	const expected = new Set(campaign.expected);
	if (
		!expected.size ||
		expected.size !== campaign.expected.length ||
		!campaign.owner ||
		!campaign.repository ||
		!campaign.campaign ||
		!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(campaign.revision)
	)
		throw new Error("Invalid campaign.");
	const artifacts = new Set<string>();
	const snapshots = new Map<string, { scope: string; file: Units }[]>();
	const files = new Map<string, Units & { content: string; semantics: string }>();
	const conflicts = new Set<string>();
	const passes: LineMap[] = [];
	for (const { origin, files: pass } of parts) {
		if (
			origin.owner !== campaign.owner ||
			origin.repository !== campaign.repository ||
			origin.campaign !== campaign.campaign ||
			origin.revision !== campaign.revision ||
			!expected.delete(origin.scope) ||
			!origin.version ||
			!origin.provider ||
			!origin.platform ||
			!/^[a-f0-9]{64}$/.test(origin.digest) ||
			artifacts.has(origin.digest)
		)
			throw new Error("Mismatched scope, duplicate artifact or invalid provenance.");
		artifacts.add(origin.digest);
		const lines: LineMap = new Map();
		const semantics = JSON.stringify([
			origin.provider,
			origin.version,
			origin.platform,
			origin.format,
			origin.reportVersion,
			origin.packageRoot,
		]);
		for (const file of pass) {
			const { path } = file;
			if (lines.has(path) || !file.content) throw new Error("Duplicate or unresolved source.");
			lines.set(path, new Map([...file.lines].map(([line, hits]) => [line, Boolean(hits)])));
			const observations = snapshots.get(path) ?? [];
			observations.push({ scope: origin.scope, file });
			snapshots.set(path, observations);
			const previous = files.get(path);
			if (!previous) {
				files.set(path, {
					...file,
					semantics,
					lines: new Map(file.lines),
					functions: file.functions && new Map(file.functions),
					branches: file.branches && new Map(file.branches),
				});
				continue;
			}
			if (previous.content !== file.content) throw new Error("Source changed within campaign.");
			// Without matching unit identities native counters cannot be unioned.
			if (
				previous.semantics !== semantics ||
				previous.sourceVersion !== file.sourceVersion ||
				file.events?.length ||
				previous.events?.length ||
				Object.values(file.totals ?? {}).some((t) => t.found) ||
				Object.values(previous.totals ?? {}).some((t) => t.found) ||
				previous.lineSemantics !== file.lineSemantics ||
				JSON.stringify(file.excludedLines) !== JSON.stringify(previous.excludedLines) ||
				JSON.stringify([...(previous.checksums ?? [])].sort()) !== JSON.stringify([...(file.checksums ?? [])].sort())
			) {
				conflicts.add(path);
				continue;
			}
			for (const key of ["functions", "branches"] as const) {
				const a = previous[key];
				const b = file[key];
				if (a && b ? !mergeUnits(a, b) : Boolean(a) !== Boolean(b)) conflicts.add(path);
			}
			// File-only function counts (Bun) cannot be unioned without identities.
			previous.functionTotals = undefined;
			for (const [line, hits] of file.lines)
				previous.lines.set(
					line,
					typeof hits === "boolean"
						? Boolean(previous.lines.get(line) || hits)
						: Math.max(Number(previous.lines.get(line) ?? 0), hits),
				);
		}
		passes.push(lines);
	}
	const { merged, incompatible } = compatibleLines(passes);
	for (const path of incompatible) conflicts.add(path);
	for (const path of conflicts) merged.delete(path);
	const report = coverageInventory(inventory, merged);
	const accepted = new Set<string>();
	for (const source of inventory) {
		const file = files.get(source.path);
		if (source.supported && file && !conflicts.has(source.path) && measured(file)) accepted.add(source.path);
	}
	const units = [...files.values()]
		.filter((f) => accepted.has(f.path))
		.sort((a, b) => (a.path < b.path ? -1 : 1))
		.map((f) => ({
			path: f.path,
			content: f.content,
			scopes: snapshots.get(f.path)?.map((s) => s.scope),
			observations:
				(snapshots.get(f.path)?.length ?? 0) > 1
					? snapshots.get(f.path)?.map(({ scope, file }) => ({
							scope,
							testName: file.testName,
							lines: [...file.lines].sort(([a], [b]) => a - b),
							functions: file.functions && [...file.functions].sort(byId),
							branches: file.branches && [...file.branches].sort(byId),
							functionTotals: file.functionTotals,
						}))
					: undefined,
			lines: [...f.lines].sort(([a], [b]) => a - b),
			mode: f.mode,
			sourceVersion: f.sourceVersion,
			testName: snapshots.get(f.path)?.length === 1 ? f.testName : undefined,
			columns: f.columns,
			lineSemantics: f.lineSemantics,
			excludedLines: f.excludedLines,
			events: f.events,
			totals: f.totals,
			checksums: f.checksums && [...f.checksums].sort(([a], [b]) => a - b),
			branches: f.branches && [...f.branches].sort(byId),
			functions: f.functions && [...f.functions].sort(byId),
			branchTotals: dimension(f.branches) ?? f.totals?.branches,
			functionTotals: dimension(f.functions) ?? f.functionTotals ?? f.totals?.functions,
		}));
	for (const { origin, files } of parts)
		if (!files.some((f) => accepted.has(f.path) && measured(f))) expected.add(origin.scope);
	const missing = [...expected].sort();
	const status = !units.length ? "invalid" : missing.length || conflicts.size ? "partial" : "complete";
	const { totals } = report;
	// Attribute a path to the most specific selected package once.
	const packages = [...new Set(parts.map((p) => p.origin.packageRoot))].sort((a, b) => b.length - a.length);
	const packageTotals = moduleTotals(
		report.sources.map((s) => ({
			...s,
			module: packages.find((pkg) => pkg !== "." && s.path.startsWith(pkg + "/")) ?? ".",
		})),
	);
	function metric(key: "functionTotals" | "branchTotals") {
		const group = units.flatMap((u) => (u[key] ? [u[key]] : []));
		if (!group.length) return;
		const found = group.reduce((n, m) => n + m.found, 0);
		const hit = group.reduce((n, m) => n + m.hit, 0);
		if (!Number.isSafeInteger(found) || !Number.isSafeInteger(hit)) throw new Error("Coverage total overflow.");
		return { files: group.length, found, hit };
	}
	return {
		schemaVersion: 1 as const,
		modelVersion,
		nativeFiles: units.length,
		lineExport: units.some((u) => !u.lines.length) ? "incomplete" : "binary-lines-only",
		campaign,
		status,
		missing,
		provenance: parts.map((p) => p.origin),
		incompatible: [...conflicts].sort(),
		...report,
		eligible: totals.measured + totals.uncovered + totals.unmeasured,
		measured: totals.measured + totals.uncovered,
		zeroHit: totals.uncovered,
		packages: packageTotals,
		functions: metric("functionTotals"),
		branches: metric("branchTotals"),
		units,
	};
}
