import type { Core } from "../../../app/devkit.ts";
import {
	add,
	comparable,
	counter,
	dimensions,
	type FileMetric,
	metricFiles,
	type Observation,
	percent,
	summary,
} from "../domain/analytics.ts";
import { compareFiles } from "../domain/comparison.ts";
import { assessCoverage } from "../domain/coverage-gates.ts";
import { coverageHierarchy, normalizeSearch, rankMatches } from "../domain/explorer.ts";
import { objects } from "../domain/history.ts";
import { effectiveGates } from "../domain/policy.ts";
import { canonicalPath } from "../domain/source-path.ts";
import { type TestPoint, testAnalytics } from "../domain/test-analytics.ts";
import { cleanLabel, validateRun } from "../domain/test-results.ts";
import { ancestry, architecture, maxAnalysisOffset, observation, resolveHistory } from "./analyze-history.ts";
import { inspectQuality } from "./application.ts";
import { coverageStore } from "./coverage-store.ts";
import { projectContext } from "./project.ts";
import { qualitySource, repositoryIdentity } from "./scope.ts";
import { sourcePage } from "./source-page.ts";

const fields = [
	"view",
	"group",
	"path",
	"file",
	"snapshot",
	"revision",
	"baseline",
	"provider",
	"profile",
	"package",
	"branch",
	"search",
	"direction",
	"sort",
	"offset",
	"limit",
	"state",
	"metric",
	"days",
	"suite",
	"case",
	"run",
	"line",
	"component",
	"module",
	"side",
	"policy",
	"historyOffset",
	"findingOffset",
] as const;
type Params = Partial<Record<(typeof fields)[number], string>>;
function number(value: string | undefined, init: number, max: number) {
	if (value === undefined) return init;
	if (!/^\d+$/.test(value) || Number(value) > max) throw Error("Invalid quality range.");
	return Number(value);
}
function parse(input: unknown) {
	if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Invalid quality request.");
	for (const [k, v] of Object.entries(input))
		if (!fields.some((f) => k === f) || typeof v !== "string" || !v.length || v.length > 512 || /\p{Cc}/u.test(v))
			throw Error("Invalid quality parameter.");
	const q = input as Params;
	for (const key of [q.file, q.path, q.package]) if (key && key !== ".") canonicalPath(key);
	const view = q.view ?? "coverage";
	if (!["coverage", "tests", "changes", "gates", "providers", "configuration"].includes(view))
		throw Error("Unknown view.");
	const metric = dimensions.find((d) => d === (q.metric ?? "lines"));
	if (!metric) throw Error("Unknown metric.");
	const limit = number(q.limit, 30, 60);
	if (!limit) throw Error("Invalid limit.");
	// Only the original flat Changes response consumes history's finding window.
	const flatChanges = view === "changes" && !q.file && q.group !== "findings";
	return {
		q,
		view,
		metric,
		limit,
		flatChanges,
		offset: number(q.offset, 0, flatChanges ? maxAnalysisOffset : 1000000),
		days: number(q.days, 0, 3650),
		historyOffset: number(q.historyOffset, 0, 8192),
	};
}
// A partial count is a subset of hit lines, never a second denominator.
function partialLines(f: FileMetric, branches?: FileMetric) {
	if (!branches?.points.length || !f.points.length) return;
	const misses = new Set<number>();
	let located = false;
	for (const p of branches.points) {
		if (!p.line || p.unknown) continue;
		located = true;
		if (!p.hit) misses.add(p.line);
	}
	if (located) return f.points.filter((p) => p.hit && p.line && misses.has(p.line)).length;
}
function tree(
	files: FileMetric[],
	q: Params,
	branches: Map<string, FileMetric> | undefined,
	owners: Map<string, string[]>,
	offset: number,
	limit: number,
) {
	const group = q.group ?? "tree";
	const prefix = q.path ? q.path + "/" : "";
	const buckets = new Map<
		string,
		{
			name: string;
			kind: string;
			sum: ReturnType<typeof counter>;
			states: Set<string>;
			count: number;
			partial?: number;
		}
	>();
	const term = normalizeSearch(q.search ?? "").toLowerCase();
	const selected = files.filter(
		(f) =>
			(!q.package || f.pkg === q.package) &&
			(!q.module || f.module === q.module) &&
			(!q.component || (owners.get(f.path) ?? ["Unassigned"]).includes(q.component)) &&
			(!term || f.path.toLowerCase().includes(term)) &&
			(!q.state || f.state === q.state) &&
			f.path.startsWith(prefix),
	);
	let partial: number | undefined;
	for (const f of selected) {
		const measured = partialLines(f, branches?.get(f.path));
		if (measured !== undefined) partial = (partial ?? 0) + measured;
		const end = f.path.indexOf("/", prefix.length);
		const kind =
			group === "package" || group === "module" || group === "component"
				? group
				: group === "tree" && end !== -1
					? "tree"
					: "file";
		const names =
			kind === "component"
				? (owners.get(f.path) ?? ["Unassigned"])
				: [kind === "tree" ? f.path.slice(0, end) : kind === "module" ? f.module : kind === "package" ? f.pkg : f.path];
		for (const name of names) {
			const b = buckets.get(name) ?? { name, kind, sum: counter(), states: new Set<string>(), count: 0 };
			if (f.total) add(b.sum, f.total);
			if (measured !== undefined) b.partial = (b.partial ?? 0) + measured;
			b.states.add(f.state);
			b.count++;
			buckets.set(name, b);
		}
	}
	const rows = [...buckets.values()].map((b) => ({
		name: b.name,
		kind: b.kind,
		found: b.sum.found,
		hit: b.sum.hit,
		missed: b.sum.found - b.sum.hit,
		percent: percent(b.sum),
		states: [...b.states],
		count: b.count,
		partial: b.partial,
	}));
	const sign = q.direction === "desc" ? -1 : 1;
	const key = ["found", "hit", "missed", "percent"].find((k) => k === q.sort) as
		| "found"
		| "hit"
		| "missed"
		| "percent"
		| undefined;
	rows.sort(
		(a, b) =>
			(!q.sort ? Number(!a.found) - Number(!b.found) : 0) ||
			sign * (key ? (a[key] ?? -1) - (b[key] ?? -1) : a.name.localeCompare(b.name)) ||
			a.name.localeCompare(b.name),
	);
	const chart = coverageHierarchy(selected, prefix);
	return {
		suggestions: term
			? rankMatches(
					selected.map((f) => f.path),
					term,
				)
			: [],
		rows: rows.slice(offset, offset + limit),
		total: rows.length,
		chart,
		subtotal: { ...summary(new Map(selected.map((f) => [f.path, f]))), partial },
	};
}
async function checkTrendHistory(
	root: string,
	current: Observation,
	trend: { id: string; at: string; revision: string; percent: number | null; reason?: string }[],
	signal: AbortSignal,
) {
	// Follow one chain in each direction from the selection, even when it is outside the window.
	const pivot = trend.findIndex(
		(p) => p.at < (current.created ?? "") || (p.at === current.created && p.id >= current.id),
	);
	const split = pivot < 0 ? trend.length : pivot;
	const gitSignal = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
	for (const newer of [false, true]) {
		let anchor = current.report.campaign.revision;
		const points = newer ? trend.slice(0, split).reverse() : trend.slice(split);
		for (const point of points) {
			if (point.reason || point.revision === anchor) continue;
			try {
				const from = newer ? anchor : point.revision;
				const to = newer ? point.revision : anchor;
				const { kind } = await ancestry(root, from, to, gitSignal);
				if (kind === "ancestor" || kind === "repeated") {
					anchor = point.revision;
					continue;
				}
				point.reason = "divergent-history";
			} catch {
				signal.throwIfAborted();
				point.reason = "history-unavailable";
			}
			point.percent = null;
		}
	}
}

async function read(core: Core, input: unknown, signal: AbortSignal) {
	const { q, view, metric, limit, offset, days, historyOffset, flatChanges } = parse(input);
	const { root } = await qualitySource(core);
	const repository = repositoryIdentity(core, root);
	const store = await coverageStore(core, signal, view === "tests" ? "tests" : "coverage");
	const page = await store.list({
		since: days ? Date.now() - days * 86400000 : undefined,
		packageRoot: view === "tests" ? q.package : undefined,
		startAt: view === "tests" ? q.run : undefined,
		repository,
		branch: q.branch,
		profile: q.profile,
		provider: q.provider,
		revision: q.revision,
		offset: historyOffset,
		limit: 40,
	});
	const history = page.results.map(({ id, manifest: m }) => ({
		id,
		revision: m.revisions[0],
		branch: m.branch,
		profile: m.profile,
		providers: m.providers,
		created: m.created,
		trust: m.trust,
		status: m.status,
		evidence: m.evidence,
		bytes: objects(m).reduce((s, o) => s + o.bytes, 0),
	}));
	const choices = await store.options(repository);
	const common = { history, historyTotal: page.total, choices, repository, limit, offset };
	let budget = 96 * 1024 * 1024;
	if (view === "tests") {
		const points: TestPoint[] = [];
		const start = q.run ? history.findIndex((h) => h.id === q.run) : 0;
		if (start < 0) throw Error("Missing test observation.");
		for (const m of history.slice(start)) {
			if (m.bytes > budget) break;
			const entry = await store.inspect(m.id, budget, true);
			budget -= m.bytes;
			const run = validateRun(entry.payload.run);
			points.push({ run, id: m.id, at: m.created });
		}
		return { ...common, view: "tests" as const, tests: testAnalytics(points, q, offset, limit) };
	}
	if (view === "providers") {
		const info = await inspectQuality(core, q.package);
		const versions = new Map<string, string>();
		for (const h of history) {
			if (h.bytes > budget || h.providers.every((p) => versions.has(p))) continue;
			budget -= h.bytes;
			const report: Observation["report"] | undefined = (await store.inspect(h.id, 96 * 1024 * 1024, true)).payload
				.report;
			for (const p of report?.provenance ?? [])
				if (!versions.has(p.provider) && p.version) versions.set(p.provider, cleanLabel(p.version));
		}
		const providers = [
			...info.providers,
			...info.catalog
				.filter((p) => !info.providers.some((c) => c.id === p.id))
				.map((p) => ({ ...p, available: false })),
		];
		return {
			...common,
			view: "providers" as const,
			providers: providers.map(({ id, available, requirements, languages, capabilities }) => ({
				id,
				available,
				requirements,
				languages,
				capabilities,
				pin: cleanLabel(info.providers.find((p) => p.id === id)?.pinned ?? "unknown"),
				observed: versions.get(id),
				last: history.find((h) => h.providers.includes(id))?.trust,
			})),
		};
	}
	const context = await projectContext(core).catch((error) => {
		if (view !== "configuration") throw error;
		return undefined;
	});
	if (!context)
		return {
			...common,
			view: "invalid" as const,
			diagnostic:
				"Cannot validate devkit/quality.json. Check JSON encoding, file access, paths, provider IDs, profiles and gate definitions.",
		};
	const { policy } = context;
	const selected =
		q.profile ?? (q.snapshot ? (await store.metadata(q.snapshot)).manifest.profile : history[0]?.profile);
	const profile = q.policy ?? (selected && Object.hasOwn(policy.profiles ?? {}, selected) ? selected : undefined);
	if (profile && !Object.hasOwn(policy.profiles ?? {}, profile)) throw Error("Unknown policy profile.");
	const name = profile ? policy.profiles?.[profile]?.policy : undefined;
	const rules = name ? (policy.policies?.[name] ?? {}) : {};
	const gates = effectiveGates(policy, profile);
	const policies = { profiles: Object.keys(policy.profiles ?? {}), profile, name, rules, gates };
	if (view === "configuration") return { ...common, view: "configuration" as const, policies, policy };
	const id = q.snapshot ?? history[0]?.id;
	if (!id) return { ...common, view: "empty" as const, policies };
	const comparison = !!q.baseline || view === "changes" || view === "gates";
	const grouped = view === "changes" && q.group === "findings" && !q.file;
	const resolved = await resolveHistory(
		core,
		{
			history: comparison ? "compare" : "analyze",
			snapshot: id,
			baseline: q.baseline,
			profile: q.profile,
			provider: q.provider,
			revision: q.revision,
			metric: q.file ? "lines" : metric,
			details: flatChanges,
			offset: flatChanges ? offset : 0,
			limit,
			ancestorOnly: true,
			cache: true,
		},
		signal,
		grouped
			? {
					search: q.search,
					sort: q.sort,
					direction: q.direction,
					path: q.path,
					limit,
					offset,
					findingOffset: number(q.findingOffset, 0, 10000000),
				}
			: undefined,
	);
	const { current, prior, analysis, reason } = resolved;
	if (q.branch && current.branch !== q.branch) throw Error("Wrong branch.");
	const files = metricFiles(current, metric);
	const base = { ...common, current: analysis.candidate, reason, baseline: analysis.baseline, dirty: current.dirty };
	if (view === "gates") {
		const assessment = assessCoverage({
			...resolved,
			profile,
			verified: current.trust === "verified-run" && !!current.evidence && (!profile || current.profile === profile),
			rules,
			gates,
			policy: name,
		});
		return {
			...base,
			view: "gates" as const,
			policies,
			assessment: {
				reusable: false as const,
				verdict: assessment.verdict,
				conditions: assessment.conditions.slice(offset, offset + limit),
				total: assessment.conditions.length,
				limitations: assessment.limitations,
			},
		};
	}
	if (q.file) {
		return {
			...base,
			view: "source" as const,
			source: await sourcePage(
				core,
				root,
				resolved,
				q.file,
				number(q.line, 1, 10000000),
				limit,
				q.side === "base",
				signal,
			),
		};
	}
	if (view === "changes")
		return {
			...base,
			view: "changes" as const,
			patch: analysis.patch,
			totals: analysis.totals,
			...(analysis.filePage && { filePage: analysis.filePage }),
			findings: analysis.findings,
			count: analysis.findingCount,
			changes: analysis.details?.changes,
			changesCount: resolved.diff?.changes.size,
		};
	const owners = new Map<string, string[]>();
	const groups =
		q.group === "component" || q.component
			? await architecture(core, root, current, [...files.keys()], signal)
			: undefined;
	for (const g of groups ?? [])
		for (const file of g.files) {
			const list = owners.get(file) ?? [];
			if (!list.includes(g.component)) list.push(g.component);
			owners.set(file, list);
		}
	const breakdown = tree(
		[...files.values()],
		q,
		metric === "lines" ? metricFiles(current, "branches") : undefined,
		owners,
		offset,
		limit,
	);
	const trend = [];
	const packages = new Set([...files.values()].map((f) => f.pkg));
	const providerKey = (o: Observation) =>
		JSON.stringify(o.report.provenance.map((p) => [p.provider, p.version, p.platform, p.packageRoot]));
	const providers = providerKey(current);
	for (const item of history.slice(0, 12)) {
		if (item.trust === "rollup") continue;
		if (item.bytes > budget) break;
		const sample =
			item.id === current.id ? current : observation(await store.inspect(item.id, budget, true), repository);
		budget -= item.bytes;
		const total = sample.report.metrics.repository[metric];
		const reason =
			comparable(sample, current, metric) ??
			(providerKey(sample) !== providers ? "provider" : !total?.found ? "no-measurement" : undefined);
		trend.push({
			id: item.id,
			at: item.created,
			profile: item.profile,
			revision: sample.report.campaign.revision,
			percent: !reason && total ? percent(total) : null,
			reason,
			found: total?.found,
			hit: total?.hit,
		});
	}
	await checkTrendHistory(root, current, trend, signal);
	const metrics = dimensions.map((key) => {
		const value = current.report.metrics.repository[key];
		const previous = prior?.report.metrics.repository[key];
		const delta =
			value && previous && value.found && previous.found && !reason && prior && !comparable(prior, current, key)
				? compareFiles(metricFiles(current, key), metricFiles(prior, key), resolved.diff, reason, {
						level: "repository",
						limit: 1,
						offset: 0,
					}).totals.percentagePoints
				: null;
		return { key, percent: value ? percent(value) : null, hit: value?.hit, found: value?.found, delta };
	});
	return {
		...base,
		view: "coverage" as const,
		metrics,
		trend,
		packages: [...packages].sort().slice(0, 100),
		components: !!groups,
		breakdown,
	};
}
export async function qualityQuery(core: Core, input: unknown, signal: AbortSignal) {
	signal.throwIfAborted();
	const { project } = await qualitySource(core);
	const data = await read(core, input, signal);
	signal.throwIfAborted();
	if ((await qualitySource(core)).project !== project || Buffer.byteLength(JSON.stringify(data)) > 512 * 1024)
		throw Error("Invalid or oversized quality result.");
	return { schemaVersion: 1 as const, ...data };
}
export type Dashboard = Awaited<ReturnType<typeof qualityQuery>>;
