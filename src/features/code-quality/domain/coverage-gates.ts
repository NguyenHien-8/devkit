import { createHash } from "node:crypto";
import { comparable, type Dimension, dimensions, metricFiles, type Observation, summary } from "./analytics.ts";
import { compareFiles } from "./comparison.ts";
import type { Diff } from "./correspondence.ts";
import { type Observation as Compact, type EffectiveGate, evaluate, type Rules, sourceKey } from "./policy.ts";

type State = "passed" | "failed" | "incomparable" | "unavailable" | "not-applicable";
export type Decision = {
	id: string;
	origin: string;
	scope: string;
	metric: Dimension;
	kind: string;
	observed: number | string | null;
	threshold: number | string;
	denominator: number | null;
	severity: "blocking" | "info";
	state: State;
	reason: string;
	evidence: string;
	baseline?: string;
};
export type GateInputs = {
	current: Observation;
	prior?: Observation;
	diff?: Diff;
	reason?: string;
	verified: boolean;
	gates: EffectiveGate[];
	rules: Rules;
	policy?: string;
	profile?: string;
	details?: boolean;
};
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function policyFingerprint({
	gates,
	rules,
	policy,
	profile,
}: Pick<GateInputs, "gates" | "rules" | "policy" | "profile">) {
	return digest([profile, policy, rules, gates]);
}
function analyze(input: GateInputs, metric: Dimension) {
	const { current, prior, diff, reason } = input;
	const files = metricFiles(current, metric);
	const before = prior && metricFiles(prior, metric);
	const mismatch =
		reason ??
		(prior?.id === current.id
			? "self-baseline"
			: diff &&
					(diff.candidate !== current.report.campaign.revision ||
						(prior && diff.base !== prior.report.campaign.revision))
				? "revision-mismatch"
				: prior && comparable(prior, current, metric));
	const result = compareFiles(files, before, diff, mismatch, {
		level: "module",
		offset: 0,
		limit: input.details ? 100 : 5,
		groupLimit: files.size + (before?.size ?? 0),
	});
	const inventory = new Map<string, { eligible: number; measured: number }>();
	for (const file of files.values()) {
		if (file.state === "unsupported" || file.state === "excluded") continue;
		const counts = inventory.get(file.module) ?? { eligible: 0, measured: 0 };
		counts.eligible++;
		if (file.total?.found) counts.measured++;
		inventory.set(file.module, counts);
	}
	const total = [...inventory.values()].reduce(
		(n, c) => ({ eligible: n.eligible + c.eligible, measured: n.measured + c.measured }),
		{ eligible: 0, measured: 0 },
	);
	const rows = new Map(result.groups.map((row) => [row.name, row]));
	return { files, inventory, total, rows, result, mismatch };
}
type Analysis = ReturnType<typeof analyze>;
function decide(g: EffectiveGate, input: GateInputs, a: Analysis, problem?: string): Decision {
	const { prior, current, diff } = input;
	const row = g.module ? a.rows.get(g.module) : a.result.totals;
	const counts = g.module ? a.inventory.get(g.module) : a.total;
	const condition: Decision = {
		id: g.origin + "/" + g.id,
		origin: g.origin,
		scope: g.module ?? "repository",
		metric: g.metric,
		kind: g.kind,
		observed: null,
		threshold: g.threshold ?? g.target ?? "complete",
		denominator: null,
		severity: g.severity,
		state: "unavailable",
		reason: "no-measurement",
		evidence: current.id,
		baseline: prior?.id,
	};
	function unknown(reason: string, state: State = "unavailable") {
		return { ...condition, state, reason };
	}
	function value(observed: number | string, pass: boolean, denominator: number | null = null): Decision {
		return { ...condition, observed, denominator, state: pass ? "passed" : "failed", reason: pass ? "met" : "not-met" };
	}
	if (problem) return unknown(problem);
	if (g.kind === "scope") {
		const found = current.report.provenance.some(
			(o) => o.scope === g.target && !current.report.missing.includes(o.scope),
		);
		return value(found ? "present" : "missing", found);
	}
	if (g.kind === "complete") return value("complete", true);
	if (g.kind === "source") {
		const source = a.files.get(g.target ?? "");
		const present = !!source?.total?.found && (!g.module || source.module === g.module);
		return value(present ? "present" : "missing", present);
	}
	if (!row) return unknown("missing-module");
	if (g.kind === "losses") {
		if (!prior) return unknown(input.reason ?? "missing-baseline");
		if (a.mismatch || !diff || !row.comparable.found || row.measurementChanges || row.unresolved)
			return unknown(a.mismatch ?? "measurement-changed", "incomparable");
		return value(row.lost, row.lost <= (g.threshold ?? 0), row.comparable.found);
	}
	if (g.kind === "patch") {
		if (!diff) return unknown(input.reason ?? "missing-patch");
		if (a.mismatch || row.unresolved || a.result.patch?.unresolved)
			return unknown(a.mismatch ?? "unresolved-patch", "incomparable");
		if (!row.patch.found)
			return unknown(a.result.patch?.status === "empty" ? "empty-patch" : "non-executable", "not-applicable");
	}
	const units =
		g.kind === "patch"
			? row.patch
			: g.kind === "measurement"
				? { found: counts?.eligible ?? 0, hit: counts?.measured ?? 0 }
				: row.candidate;
	if (!units.found) return condition;
	const pct = (100 * units.hit) / units.found;
	return value(pct, pct >= (g.threshold ?? 0), units.found);
}

// Keep legacy percentage and source rules on the same evaluator as quality profiles.
function legacy(o: Observation): Compact {
	const r = o.report;
	return {
		status: "passed",
		verified: true,
		reference: o.id,
		summary: {},
		lines: r.metrics.repository.lines?.found ?? r.totals.lines,
		covered: r.metrics.repository.lines?.hit ?? r.totals.covered,
		coverageRevision: r.campaign.revision,
		coverage: {
			schemaVersion: 1,
			basis: o.policy,
			complete:
				r.status === "complete" &&
				(r.lineExport === "binary-lines-only" ||
					r.units.every((u) => u.totals?.statements?.found || u.totals?.lines?.found)),
			eligible: r.eligible,
			unmeasured: r.totals.unmeasured,
			unsupported: r.totals.unsupported,
			zeroHit: r.zeroHit,
			scopes: r.provenance.map((p) => p.scope),
			sources: r.sources.filter((s) => "lines" in s).map((s) => sourceKey(s.path)),
			modules: r.modules,
		},
	};
}
function existing(input: GateInputs, a: Analysis, problem?: string): Decision[] {
	const { current, prior, rules, policy } = input;
	const obs = legacy(current);
	const base = prior && legacy(prior);
	const { patch, totals } = a.result;
	if (base)
		base.incomparable =
			!!a.mismatch ||
			!input.diff ||
			!!totals.measurementChanges ||
			!!totals.unresolved ||
			!!totals.introduced ||
			!!totals.removed;
	if (patch && obs.coverage && !a.mismatch)
		obs.coverage.patch = { ...patch, removed: patch.deleted, lines: patch.found, covered: patch.hit };
	return evaluate({ id: "report", capabilities: ["coverage"] }, obs, rules, base)
		.conditions.filter(
			(c) => !["execution", "tests", "evidence", "measured lines", "maxSkipped", "maxTodo"].includes(c.name),
		)
		.map((c) => {
			const [kind = "", name] = c.name.split(" ");
			const denominator =
				kind === "minCoverage" || kind === "noCoverageRegression"
					? obs.lines
					: kind === "minMeasurement"
						? obs.coverage?.eligible
						: kind === "minPatchCoverage"
							? patch?.found
							: kind === "moduleCoverage" && name
								? obs.coverage?.modules[name]?.lines
								: null;
			const presence = c.required === "present";
			const unavailable = !!problem || (c.observed === null && !presence);
			return {
				id: "policy/" + policy + "/" + c.name,
				origin: "policy/" + policy,
				scope: kind === "moduleCoverage" && name ? name : "repository",
				metric: "lines",
				kind,
				observed: c.observed ?? (presence && !problem ? "missing" : null),
				threshold: c.required,
				denominator: denominator ?? null,
				severity: c.blocking ? "blocking" : "info",
				state: unavailable ? "unavailable" : c.passed ? "passed" : "failed",
				reason: problem ?? (unavailable ? "missing-or-incompatible" : c.passed ? "met" : "not-met"),
				evidence: current.id,
				baseline: prior?.id,
			};
		});
}

export function assessCoverage(input: GateInputs) {
	const { current, prior, verified, profile, gates } = input;
	const r = current.report;
	const problem =
		!verified || current.trust !== "verified-run"
			? "unverified-evidence"
			: r.status !== "complete" || !r.completeness.artifacts || !r.completeness.execution
				? "incomplete-campaign"
				: undefined;
	const conditions: Decision[] = [];
	const metrics = dimensions.map((metric) => {
		const a = analyze(input, metric);
		if (metric === "lines") conditions.push(...existing(input, a, problem));
		for (const gate of gates) if (gate.metric === metric) conditions.push(decide(gate, input, a, problem));
		const { totals, patch, findings, findingCount } = a.result;
		return {
			metric,
			...summary(a.files),
			totals,
			patch,
			reason: a.mismatch,
			findingCount,
			findings: findings.slice(0, input.details ? 100 : 5),
		};
	});
	const verdict =
		problem || conditions.some((c) => c.severity === "blocking" && c.state !== "passed" && c.state !== "not-applicable")
			? "blocked"
			: "passed";
	const policy = policyFingerprint(input);
	const baseline = prior && { id: prior.id, revision: prior.report.campaign.revision };
	const revision = r.campaign.revision;
	const id =
		"report:v1:" +
		digest([current.id, revision, policy, baseline, input.diff?.base, input.reason, conditions, verdict]);
	return {
		schemaVersion: 1 as const,
		id,
		profile,
		policy,
		verdict,
		verified: !problem,
		revision,
		repository: r.campaign.repository,
		campaign: r.campaign.campaign,
		observation: current.id,
		evidence: current.evidence,
		baseline,
		baseRevision: input.diff?.base,
		limitations: [
			...(current.limitations ?? []),
			...(problem ? [problem] : []),
			...(input.reason ? [input.reason] : []),
		],
		conditions,
		metrics,
		modules: r.modules,
		providers: r.provenance.map(({ scope, provider, version, digest }) => ({ scope, provider, version, digest })),
	};
}
export type Assessment = ReturnType<typeof assessCoverage>;
