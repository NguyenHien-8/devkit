import { compatibleLines, type LineMap } from "./coverage.ts";
import type { ReportFormat, Units } from "./coverage-readers.ts";
import { coverageInventory, moduleTotals, type Source } from "./inventory.ts";

export type Campaign = { owner: string; repository: string; revision: string; campaign: string; expected: string[] };
export type Origin = Omit<Campaign, "expected"> & {
	scope: string;
	provider: string;
	version: string;
	format: ReportFormat;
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
		const semantics = JSON.stringify([origin.provider, origin.version, origin.platform, origin.format]);
		for (const file of pass) {
			const { path } = file;
			if (lines.has(path) || !file.content) throw new Error("Duplicate or unresolved source.");
			lines.set(path, new Map([...file.lines].map(([line, hits]) => [line, hits > 0])));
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
			if (previous.semantics !== semantics) {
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
			for (const [line, hits] of file.lines) previous.lines.set(line, Math.max(previous.lines.get(line) ?? 0, hits));
		}
		passes.push(lines);
	}
	const { merged, incompatible } = compatibleLines(passes);
	for (const path of incompatible) conflicts.add(path);
	for (const path of conflicts) merged.delete(path);
	const report = coverageInventory(inventory, merged);
	const accepted = new Set(report.sources.filter((s) => "lines" in s).map((s) => s.path));
	const units = [...files.values()]
		.filter((f) => accepted.has(f.path))
		.sort((a, b) => (a.path < b.path ? -1 : 1))
		.map((f) => ({
			path: f.path,
			content: f.content,
			lines: [...f.lines].sort(([a], [b]) => a - b),
			branches: f.branches && [...f.branches],
			functions: f.functions && [...f.functions],
			branchTotals: dimension(f.branches),
			functionTotals: dimension(f.functions) ?? f.functionTotals,
		}));
	for (const { origin, files } of parts)
		if (!files.some((f) => f.lines.size && accepted.has(f.path))) expected.add(origin.scope);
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
		campaign,
		status,
		missing,
		provenance: parts.map((p) => p.origin),
		incompatible: [...conflicts].sort(),
		...report,
		eligible: totals.measured + totals.uncovered + totals.unmeasured,
		measured: units.length,
		zeroHit: totals.uncovered,
		packages: packageTotals,
		functions: metric("functionTotals"),
		branches: metric("branchTotals"),
		units,
	};
}
