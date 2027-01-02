import { createHash } from "node:crypto";
import { type Dimension, dimensions } from "./analytics.ts";
import { type Capability, capabilities, type Selection } from "./provider.ts";

export const coverageMetrics = [
	"minCoverage",
	"noCoverageRegression",
	"minMeasurement",
	"maxUnmeasured",
	"requiredSources",
	"requiredScopes",
	"moduleCoverage",
	"minPatchCoverage",
	"completeReports",
] as const;
export const metrics = ["maxWarnings", "maxSkipped", "maxTodo", ...coverageMetrics] as const;
export type Metric = (typeof metrics)[number];
export type Rules = Partial<
	Record<
		Exclude<
			Metric,
			"noCoverageRegression" | "completeReports" | "requiredSources" | "requiredScopes" | "moduleCoverage"
		>,
		number
	>
> & {
	noCoverageRegression?: boolean;
	completeReports?: boolean;
	requiredSources?: string[];
	requiredScopes?: string[];
	moduleCoverage?: Record<string, number>;
	informational?: Metric[];
};
export type Step = Pick<Selection, "provider" | "file" | "profile" | "coverage" | "packageRoot"> & {
	id: string;
	capabilities: Capability[];
	required?: boolean;
	after?: string[];
	criteria?: number[];
};
export type Profile = {
	checks: Step[];
	gates?: CoverageGate[];
	policy?: string;
	timeoutMs?: number;
	maxOutputBytes?: number;
	concurrency?: number;
};
export type CoverageGate = {
	id: string;
	kind: "coverage" | "patch" | "measurement" | "losses" | "scope" | "source" | "complete";
	metric?: Dimension;
	threshold?: number;
	target?: string;
	severity?: "blocking" | "info";
};
type Layers = { project?: CoverageGate[]; repository?: CoverageGate[]; modules?: Record<string, CoverageGate[]> };
export type Profiles = { profiles?: Record<string, Profile>; policies?: Record<string, Rules>; coverageGates?: Layers };
export type EffectiveGate = CoverageGate & {
	origin: string;
	module?: string;
	metric: Dimension;
	severity: "blocking" | "info";
};

function validateGates(value: unknown, module = false) {
	if (!Array.isArray(value) || !value.length || value.length > 64) throw Error("Select 1 to 64 coverage conditions.");
	const ids = new Set<string>();
	for (const g of value) {
		object(g, ["id", "kind", "metric", "threshold", "target", "severity"]);
		if (!key(g.id) || ids.has(g.id)) throw Error("Duplicate or invalid coverage condition.");
		ids.add(g.id);
		const kind = String(g.kind);
		if (
			typeof g.kind !== "string" ||
			!["coverage", "patch", "measurement", "losses", "scope", "source", "complete"].includes(kind) ||
			(g.severity !== undefined && g.severity !== "info" && g.severity !== "blocking") ||
			(g.metric !== undefined && !dimensions.some((m) => m === g.metric))
		)
			throw Error("Invalid coverage condition.");
		if (["complete", "scope"].includes(kind) && (module || g.metric !== undefined))
			throw Error("Campaign conditions have no module or metric.");
		if (kind === "source" || kind === "scope") {
			if (
				typeof g.target !== "string" ||
				!g.target.trim() ||
				/[\\:\p{Cc}]/u.test(g.target) ||
				g.target.split("/").some((s) => !s || s === "." || s === "..")
			)
				throw Error("Invalid coverage target.");
		} else if (g.target !== undefined) throw Error("Unexpected coverage target.");
		if (["coverage", "patch", "measurement", "losses"].includes(kind)) {
			if (
				typeof g.threshold !== "number" ||
				!Number.isFinite(g.threshold) ||
				g.threshold < 0 ||
				(kind === "losses" ? !Number.isSafeInteger(g.threshold) : g.threshold > 100)
			)
				throw Error("Invalid coverage threshold.");
		} else if (g.threshold !== undefined) throw Error("Unexpected coverage threshold.");
	}
}
// Inheritance is cumulative. A lower layer can add a stricter constraint,
// never replace an inherited condition or downgrade its severity.
export function effectiveGates(config: Profiles, profile?: string) {
	const layers = config.coverageGates;
	const gates: EffectiveGate[] = [];
	function append(entries: CoverageGate[] | undefined, origin: string, module?: string) {
		for (const g of entries ?? [])
			gates.push({ ...g, metric: g.metric ?? "lines", severity: g.severity ?? "blocking", origin, module });
	}
	append(layers?.project, "project");
	append(layers?.repository, "repository");
	for (const name of Object.keys(layers?.modules ?? {}).sort()) append(layers?.modules?.[name], "module/" + name, name);
	if (profile) {
		if (!key(profile) || !config.profiles?.[profile]) throw Error("Unknown coverage profile.");
		append(config.profiles[profile].gates, "profile/" + profile);
	}
	if (gates.length > 128) throw Error("Too many effective coverage conditions.");
	return gates;
}

export function key(value: unknown): value is string {
	return (
		typeof value === "string" &&
		/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(value) &&
		!Object.hasOwn(Object.prototype, value)
	);
}
function object(value: unknown, fields?: readonly string[]): asserts value is Record<string, unknown> {
	if (
		!value ||
		typeof value !== "object" ||
		Array.isArray(value) ||
		Object.keys(value).some((k) => !key(k) || (fields && !fields.includes(k)))
	)
		throw new Error("Unknown or invalid quality configuration field.");
}
function list<T>(value: unknown, valid: (entry: T) => boolean): asserts value is T[] {
	if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length || !value.every(valid))
		throw new Error("Expected a nonempty list of distinct supported selections.");
}
export function validateProfiles(config: Profiles) {
	const layers = config.coverageGates;
	if (layers !== undefined) {
		object(layers, ["project", "repository", "modules"]);
		if (layers.project !== undefined) validateGates(layers.project);
		if (layers.repository !== undefined) validateGates(layers.repository);
		if (layers.modules !== undefined) {
			object(layers.modules);
			for (const gates of Object.values(layers.modules)) validateGates(gates, true);
		}
		effectiveGates(config);
	}
	if (config.policies !== undefined) {
		object(config.policies);
		for (const policy of Object.values(config.policies)) {
			object(policy, [...metrics, "informational"]);
			for (const [field, value] of Object.entries(policy)) {
				if (field === "informational") list<Metric>(value, (m) => metrics.includes(m) && policy[m] !== undefined);
				else if (field === "requiredSources" || field === "requiredScopes")
					list<string>(
						value,
						(v) => typeof v === "string" && !!v && !/[\\:\0\r\n]/.test(v) && !v.split("/").includes(".."),
					);
				else if (field === "moduleCoverage") {
					object(value);
					if (
						!Object.keys(value).length ||
						Object.values(value).some((n) => typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100)
					)
						throw new Error("Invalid module threshold.");
				} else if (field === "noCoverageRegression" || field === "completeReports") {
					if (typeof value !== "boolean") throw new Error("Expected a boolean regression rule.");
				} else if (
					typeof value !== "number" ||
					!Number.isFinite(value) ||
					value < 0 ||
					(field.startsWith("min") ? value > 100 : !Number.isSafeInteger(value))
				)
					throw new Error("Invalid quality threshold " + field);
			}
		}
	}
	if (config.profiles === undefined) return;
	object(config.profiles);
	for (const [name, profile] of Object.entries(config.profiles)) {
		object(profile, ["checks", "policy", "timeoutMs", "maxOutputBytes", "concurrency", "gates"]);
		if (profile.gates !== undefined) validateGates(profile.gates);
		effectiveGates(config, name);
		if (profile.policy !== undefined && (!key(profile.policy) || !config.policies?.[profile.policy]))
			throw new Error("Unknown policy in " + name);
		for (const k of ["timeoutMs", "maxOutputBytes", "concurrency"] as const) {
			const n = profile[k];
			if (n !== undefined && (!Number.isSafeInteger(n) || n < 1 || n > (k === "concurrency" ? 4 : 2147483647)))
				throw new Error("Invalid profile limit " + k);
		}
		if (!Array.isArray(profile.checks) || !profile.checks.length || profile.checks.length > 32)
			throw new Error("Select 1 to 32 quality checks.");
		const seen = new Set<string>();
		for (const step of profile.checks) {
			object(step, [
				"id",
				"provider",
				"capabilities",
				"required",
				"packageRoot",
				"file",
				"profile",
				"coverage",
				"criteria",
				"after",
			]);
			if (!key(step.id) || seen.has(step.id)) throw new Error("Missing or duplicate quality check ID.");
			list<Capability>(step.capabilities, (c) => capabilities.includes(c) && c !== "format");
			for (const s of [step.profile, step.provider])
				if (s !== undefined && !key(s)) throw new Error("Invalid provider or native profile.");
			for (const s of [step.file, step.packageRoot])
				if (
					s !== undefined &&
					(typeof s !== "string" ||
						!s.trim() ||
						/[\\:\0\r\n]/.test(s) ||
						s.startsWith("/") ||
						s.split("/").includes(".."))
				)
					throw new Error("Use a relative quality path.");
			for (const b of [step.required, step.coverage])
				if (b !== undefined && typeof b !== "boolean") throw new Error("Expected a boolean quality option.");
			if (step.after !== undefined) list<string>(step.after, (id) => seen.has(id));
			if (step.criteria !== undefined) list<number>(step.criteria, (i) => Number.isSafeInteger(i) && i > 0);
			if (
				(step.file && step.profile) ||
				(step.coverage === false && step.capabilities.includes("coverage")) ||
				(step.coverage && !step.capabilities.includes("test"))
			)
				throw new Error("Contradictory quality selection.");
			seen.add(step.id);
		}
		if (!profile.checks.some((s) => s.required !== false)) throw new Error("A profile needs a required check.");
	}
}

export function sourceKey(path: string) {
	return createHash("sha256").update(path).digest("base64url");
}
export type Observation = {
	coverageRevision?: string;
	incomparable?: boolean;
	status: string;
	verified: boolean;
	reference?: string;
	summary: Record<string, number>;
	lines?: number;
	covered?: number;
	coverage?: {
		statements?: { found: number; hit: number };
		schemaVersion: 1;
		basis: string;
		complete: boolean;
		eligible: number;
		unmeasured: number;
		unsupported: number;
		zeroHit: number;
		scopes: string[];
		sources: string[];
		modules: ReturnType<typeof import("./inventory.ts").moduleTotals>;
		patch?: {
			base: string;
			candidate: string;
			added: number;
			removed: number;
			unresolved: number;
			lines: number;
			covered: number;
		};
	};
	reason?: string;
};
export function evaluate(
	step: Step,
	observation: Observation,
	rules: Rules,
	baseline?: Observation,
	assessment?: import("./coverage-gates.ts").Assessment,
) {
	const conditions: {
		name: string;
		observed: number | string | null;
		required: number | string;
		blocking: boolean;
		passed: boolean;
	}[] = [];
	const required = step.required !== false;
	function condition(
		name: string,
		value: number | string | null,
		expected: number | string,
		passed: boolean,
		blocking = required,
	) {
		conditions.push({ name, observed: value, required: expected, passed, blocking });
	}
	condition("execution", observation.status, "passed", observation.status === "passed");
	condition(
		"evidence",
		observation.verified ? "verified" : (observation.reason ?? "missing"),
		"verified",
		observation.verified && !!observation.reference,
	);
	const { summary } = observation;
	const test = step.capabilities.some((c) => c === "test" || c === "coverage");
	const coverage = step.coverage || step.capabilities.includes("coverage");
	if (step.capabilities.some((c) => c === "lint" || c === "format-check" || c === "type-check"))
		condition("errors", summary.errors ?? null, 0, summary.errors === 0);
	if (test)
		condition(
			"tests",
			summary.passed ?? null,
			"> 0 passed and 0 failures",
			Boolean(summary.passed) && summary.failed === 0,
		);
	const statements = observation.coverage?.statements;
	if (coverage && statements)
		condition(
			"measured statements",
			statements.found,
			"> 0 with valid hits",
			Number.isSafeInteger(statements.found) &&
				Number.isSafeInteger(statements.hit) &&
				statements.found > 0 &&
				statements.hit >= 0 &&
				statements.hit <= statements.found,
		);
	else if (coverage)
		condition(
			"measured lines",
			observation.lines ?? null,
			"> 0 with valid hits",
			Number.isSafeInteger(observation.lines) &&
				Number.isSafeInteger(observation.covered) &&
				(observation.lines ?? 0) > 0 &&
				(observation.covered ?? -1) >= 0 &&
				(observation.covered ?? 0) <= (observation.lines ?? 0),
		);
	function threshold(metric: Metric, value: number | undefined, expected: number | undefined, lower = false) {
		if (expected === undefined) return;
		condition(
			metric,
			value ?? null,
			(lower ? ">= " : "<= ") + expected,
			value !== undefined && (lower ? value >= expected : value <= expected),
			required && !rules.informational?.includes(metric),
		);
	}
	if (step.capabilities.includes("lint")) threshold("maxWarnings", summary.warnings, rules.maxWarnings);
	if (test) {
		threshold("maxSkipped", summary.skipped, rules.maxSkipped);
		threshold("maxTodo", summary.todo, rules.maxTodo);
	}
	if (coverage) {
		const percent = (o?: Observation) =>
			o?.lines && o.covered !== undefined ? (100 * o.covered) / o.lines : undefined;
		threshold("minCoverage", percent(observation), rules.minCoverage, true);
		const report = observation.coverage;
		threshold(
			"minMeasurement",
			report?.eligible ? (100 * (report.eligible - report.unmeasured)) / report.eligible : undefined,
			rules.minMeasurement,
			true,
		);
		threshold("maxUnmeasured", report?.unmeasured, rules.maxUnmeasured);
		const patch = report?.patch;
		threshold(
			"minPatchCoverage",
			patch?.lines && !patch.unresolved && patch.base === baseline?.coverageRevision
				? (100 * patch.covered) / patch.lines
				: undefined,
			rules.minPatchCoverage,
			true,
		);
		const requireValue = (metric: Metric, id: string, found: boolean) =>
			condition(
				metric + " " + id,
				found ? "present" : null,
				"present",
				found,
				required && !rules.informational?.includes(metric),
			);
		if (rules.completeReports) requireValue("completeReports", "all", !!report?.complete);
		for (const id of rules.requiredSources ?? [])
			requireValue("requiredSources", id, !!report?.sources.includes(sourceKey(id)));
		for (const id of rules.requiredScopes ?? []) requireValue("requiredScopes", id, !!report?.scopes.includes(id));
		for (const [name, min] of Object.entries(rules.moduleCoverage ?? {})) {
			const m = report?.modules[name];
			const pct = m?.lines ? (100 * m.covered) / m.lines : null;
			condition(
				"moduleCoverage " + name,
				pct,
				">= " + min,
				pct !== null && pct >= min,
				required && !rules.informational?.includes("moduleCoverage"),
			);
		}
		if (rules.noCoverageRegression) {
			const previous = baseline?.incomparable ? undefined : percent(baseline);
			if (previous === undefined)
				condition(
					"noCoverageRegression",
					null,
					"comparable baseline",
					false,
					required && !rules.informational?.includes("noCoverageRegression"),
				);
			else threshold("noCoverageRegression", percent(observation), previous, true);
		}
	}
	if (coverage && assessment) {
		for (const c of assessment.conditions)
			if (!c.origin.startsWith("policy/") || c.state !== "passed")
				condition(
					c.id,
					c.observed,
					c.threshold,
					c.state === "passed" || c.state === "not-applicable",
					required && c.severity === "blocking",
				);
	}
	return {
		id: step.id,
		report: coverage ? assessment?.id : undefined,
		required,
		criteria: step.criteria,
		reference: observation.reference,
		conditions,
		passed: conditions.every((c) => !c.blocking || c.passed),
	};
}
