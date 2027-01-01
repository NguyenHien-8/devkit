import { isDeepStrictEqual } from "node:util";

import { modelVersion, type ReportFormat, type Units } from "./coverage-readers.ts";
import { coverageInventory, moduleTotals, packageOf, type Source } from "./inventory.ts";
import { measured, type Sample, unionFile } from "./measurement.ts";
import type { Metric, Total } from "./readers/model.ts";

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
	executionDigest?: string;
	instrumentation?: Partial<Record<Metric, string>>;
};
export type MappingDecision = {
	reported: string;
	prefix?: string;
	generated?: string;
	digest?: string;
	mapDigest?: string;
};
export type Measurement = { origin: Origin; files: (Units & { content: string; mappings?: MappingDecision[] })[] };
function byId([a]: [string, unknown], [b]: [string, unknown]) {
	return a < b ? -1 : a > b ? 1 : 0;
}
function dimension(values?: Map<string, number | null>) {
	return values && { found: values.size, hit: [...values.values()].filter(Boolean).length };
}
function observation(f: Units) {
	return {
		lines: [...f.lines].sort(([a], [b]) => a - b),
		testName: f.testName,
		mode: f.mode,
		sourceVersion: f.sourceVersion,
		columns: f.columns,
		lineSemantics: f.lineSemantics,
		excludedLines: f.excludedLines,
		events: f.events,
		totals: f.totals,
		checksums: f.checksums && [...f.checksums].sort(([a], [b]) => a - b),
		branches: f.branches && [...f.branches].sort(byId),
		functions: f.functions && [...f.functions].sort(byId),
		functionTotals: f.functionTotals,
	};
}
function select(c: Campaign, parts: Measurement[]) {
	const expected = new Set(c.expected);
	if (
		!expected.size ||
		expected.size !== c.expected.length ||
		!c.owner ||
		!c.repository ||
		!c.campaign ||
		!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(c.revision)
	)
		throw new Error("Invalid campaign.");
	const scopes = new Map<string, Measurement>();
	const artifacts = new Set<string>();
	for (const part of parts) {
		const { origin: o } = part;
		const previous = scopes.get(o.scope);
		const artifact = o.executionDigest ? JSON.stringify([o.digest, o.executionDigest]) : o.digest;
		if (previous && isDeepStrictEqual(previous, part)) continue;
		if (
			o.owner !== c.owner ||
			o.repository !== c.repository ||
			o.campaign !== c.campaign ||
			o.revision !== c.revision ||
			!expected.has(o.scope) ||
			previous ||
			!o.version ||
			!o.provider ||
			!o.platform ||
			(o.executionDigest !== undefined && !/^[a-f0-9]{64}$/.test(o.executionDigest)) ||
			!/^[a-f0-9]{64}$/.test(o.digest) ||
			artifacts.has(artifact)
		)
			throw new Error("Mismatched scope, duplicate artifact or invalid provenance.");
		artifacts.add(artifact);
		scopes.set(o.scope, part);
	}
	return c.expected.flatMap((id) => scopes.get(id) ?? []);
}

function metrics(file: Units) {
	const totals = { ...file.totals };
	if (file.lines.size) {
		let hit = 0;
		for (const count of file.lines.values()) if (count) hit++;
		totals.lines = { found: file.lines.size, hit };
	}
	if (file.functions || file.functionTotals) totals.functions = dimension(file.functions) ?? file.functionTotals;
	if (file.branches) totals.branches = dimension(file.branches);
	return totals;
}
type Summary = Partial<Record<Metric, Total & { files: number }>>;
function add(target: Summary, counts: Partial<Record<Metric, Total>>) {
	for (const key of Object.keys(counts) as Metric[]) {
		const n = counts[key];
		if (!n) continue;
		target[key] ??= { found: 0, hit: 0, files: 0 };
		const t = target[key];
		t.files++;
		t.found += n.found;
		t.hit += n.hit;
		if (!Number.isSafeInteger(t.found) || !Number.isSafeInteger(t.hit)) throw new Error("Coverage total overflow.");
	}
}
function bucket(map: Map<string, Summary>, key: string) {
	let total = map.get(key);
	if (!total) {
		total = {};
		map.set(key, total);
	}
	return total;
}
export function aggregateCoverage(campaign: Campaign, inventory: Source[], input: Measurement[]) {
	const parts = select(campaign, input);
	const packages = new Set(parts.map((p) => p.origin.packageRoot));
	const sources = new Map<string, Source>();
	for (const s of inventory) {
		const prior = sources.get(s.path);
		if (prior && !isDeepStrictEqual(prior, s)) throw new Error("Conflicting source identity.");
		if (s.packageRoot) packages.add(s.packageRoot);
		sources.set(s.path, s);
	}
	const groups = new Map<string, Sample[]>();
	for (const { origin, files } of parts) {
		const seen = new Set<string>();
		for (const file of files) {
			const { path, content } = file;
			if (!sources.has(path) || seen.has(path) || !/^[a-f0-9]{64}$/.test(content))
				throw new Error("Duplicate or unresolved source.");
			seen.add(path);
			const group = groups.get(path) ?? [];
			if (group.length && group[0]?.file.content !== content) throw new Error("Source changed within campaign.");
			group.push({ origin, file });
			groups.set(path, group);
		}
	}
	const ordered = [...sources.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
	const incompatible = new Set<string>();
	const conflicts: { path: string; metric: Metric; reason: string; scopes: string[] }[] = [];
	const merged = new Map<string, Units["lines"]>();
	const pending = new Set(campaign.expected);
	const byProvider = new Map<string, Summary>();
	const byPlatform = new Map<string, Summary>();
	const byPackage = new Map<string, Summary>();
	const byLanguage = new Map<string, Summary>();
	const metricsTotal: Summary = {};
	const units = [];
	const identity = [];
	for (const { path, supported, language } of ordered) {
		const group = groups.get(path);
		const pkg = packageOf(path, packages);
		const content = group?.[0]?.file.content;
		identity.push({
			path,
			repository: campaign.repository,
			packageRoot: pkg,
			language,
			content,
			classification: supported ? "production" : "unsupported",
			reason: supported ? "eligible production source" : "no selected provider for package and language",
		});
		if (!group || !supported) continue;
		const scopes = group.map((s) => s.origin.scope);
		const f = unionFile(group, (metric, reason) => {
			incompatible.add(path);
			conflicts.push({ path, metric, reason, scopes });
		});
		const counts = metrics(f);
		for (const [field, buckets] of [
			["provider", byProvider],
			["platform", byPlatform],
		] as const) {
			const subsets = new Map<string, Sample[]>();
			for (const s of group) {
				const key = s.origin[field];
				const subset = subsets.get(key) ?? [];
				subset.push(s);
				subsets.set(key, subset);
			}
			for (const [key, subset] of subsets)
				add(bucket(buckets, key), subset.length === group.length ? counts : metrics(unionFile(subset, () => {})));
		}

		if (!measured(f)) continue;
		for (const s of group) if (measured(s.file)) pending.delete(s.origin.scope);
		if (f.lines.size) merged.set(path, f.lines);
		add(metricsTotal, counts);
		add(bucket(byPackage, pkg), counts);
		add(bucket(byLanguage, language ?? "unknown"), counts);
		units.push({
			path,
			content,
			scopes,
			...observation(f),
			observations:
				group.length > 1 ? group.map(({ origin, file }) => ({ scope: origin.scope, ...observation(file) })) : undefined,
			mappings: group.flatMap((s) => s.file.mappings?.map((m) => ({ ...m, scope: s.origin.scope })) ?? []),
			branchTotals: counts.branches,
			functionTotals: counts.functions,
		});
	}
	const missing = [...pending].sort();
	const status = !units.length ? "invalid" : missing.length || incompatible.size ? "partial" : "complete";
	const report = coverageInventory(ordered, merged);
	const { totals } = report;
	const measuredCount = totals.measured + totals.uncovered;
	const received = new Set(parts.map((p) => p.origin.scope));
	const missingArtifacts = campaign.expected.filter((scope) => !received.has(scope));
	return {
		schemaVersion: 1 as const,
		modelVersion,
		nativeFiles: units.length,
		lineExport: units.some((u) => !u.lines.length) ? "incomplete" : "binary-lines-only",
		campaign,
		status,
		missing,
		provenance: parts.map((p) => p.origin),
		incompatible: [...incompatible].sort(),
		conflicts,
		rejected: [...incompatible].map((path) => ({
			path,
			observations: groups.get(path)?.map((s) => ({
				scope: s.origin.scope,
				content: s.file.content,
				mappings: s.file.mappings,
				...observation(s.file),
			})),
		})),
		...report,
		lcov: incompatible.size ? undefined : report.lcov,
		eligible: measuredCount + totals.unmeasured,
		measured: measuredCount,
		zeroHit: totals.uncovered,
		completeness: {
			artifacts: !missingArtifacts.length,
			missingArtifacts,
			execution: !missingArtifacts.length && parts.every((p) => p.files.some(measured)),
			acceptedScopes: !missing.length,
			inventory: ordered.length,
			nativeUnmeasured: measuredCount + totals.unmeasured - units.length,
			lineMeasurements: !totals.unmeasured && !incompatible.size,
		},
		packages: moduleTotals(report.sources.map((s) => ({ ...s, module: packageOf(s.path, packages) }))),
		metrics: {
			repository: metricsTotal,
			packages: Object.fromEntries(byPackage),
			languages: Object.fromEntries(byLanguage),
			providers: Object.fromEntries(byProvider),
			platforms: Object.fromEntries(byPlatform),
		},
		functions: metricsTotal.functions,
		branches: metricsTotal.branches,
		identity,
		units,
	};
}
