import { createHash } from "node:crypto";

export type Outcome = "passed" | "failed" | "skipped" | "todo" | "error";
export type Attempt = { outcome: Outcome; ms?: number };
export type Sample = Attempt & { suite: string; name: string; retries?: number };
export type TestCase = {
	id: string;
	suite: string;
	name: string;
	attempts: Attempt[];
	retries: number;
	duplicate: boolean;
};
export const outcomes = ["passed", "failed", "skipped", "todo", "error"] as const;
export function cleanLabel(name: string) {
	return !name ||
		name.length > 200 ||
		/\p{Cc}|(?:^|\s)(?:[a-z]:[\\/]|[\\/])|:\/\/|[\\]|(?:password|passwd|secret|token|api[-_]?key|authorization|bearer|credential|PRIVATE KEY|gh[pousr]_|github_pat_|AKIA|[\w-]{32,}|\S+@\S+)/iu.test(
			name,
		)
		? "[redacted]"
		: name;
}
export function identity(...parts: unknown[]) {
	return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
export function duration(value: unknown) {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1e10
		? Math.round(value * 1000) / 1000
		: undefined;
}
export function cases(scope: string, samples: Sample[]) {
	const seen = new Map<string, TestCase[]>();
	return samples.map((s) => {
		const key = identity(scope, s.suite, s.name);
		const same = seen.get(key) ?? [];
		if (same[0]) same[0].duplicate = true;
		const row: TestCase = {
			id: identity(key, same.length),
			suite: cleanLabel(s.suite),
			name: cleanLabel(s.name),
			attempts: [{ outcome: s.outcome, ms: duration(s.ms) }],
			retries: Number.isSafeInteger(s.retries) && Number(s.retries) > 0 ? Number(s.retries) : 0,
			duplicate: !!same.length,
		};
		same.push(row);
		seen.set(key, same);
		return row;
	});
}
// Read structured cases only from a completed producer report. An opaque retry
// count is useful, but does not imply any particular intermediate outcome.
export function samples(provider: string, text: string) {
	const result: Sample[] = [];
	if (provider === "go") {
		for (const line of text.trim().split("\n")) {
			const { Package, Test, Action, Elapsed } = JSON.parse(line);
			if (Test && ["pass", "fail", "skip"].includes(Action))
				result.push({
					suite: Package,
					name: Test,
					outcome: Action === "pass" ? "passed" : Action === "skip" ? "skipped" : "failed",
					ms: duration(Elapsed * 1000),
				});
		}
	}
	if (provider === "vitest-v8" || provider === "vitest-istanbul") {
		for (const suite of JSON.parse(text).testResults)
			for (const a of suite.assertionResults)
				result.push({
					suite: [String(suite.name).split(/[\\/]/).at(-1), ...(a.ancestorTitles ?? [])].join(" › "),
					name: a.title,
					outcome: a.status === "pending" ? "skipped" : a.status,
					ms: duration(a.duration),
					retries: a.retryCount,
				});
	}
	return result;
}
export type TestRun = {
	version: 1;
	provider: string;
	toolVersion: string;
	platform: string;
	packageRoot: string;
	revision: string;
	selection: string;
	environment: string;
	branch?: string;
	profile?: string;
	task?: string;
	specification?: string;
	evidence?: string;
	snapshot?: string;
	status: string;
	durationMs: number;
	counts: Record<Outcome, number>;
	cases: TestCase[];
	truncated: boolean;
	complete: boolean;
	dirty: boolean;
	digest: string;
};
export function validateRun(r: TestRun) {
	if (
		r?.version !== 1 ||
		!["passed", "failed", "error", "cancelled", "stale", "invalid-report", "unavailable"].includes(r.status) ||
		[r.dirty, r.truncated, r.complete].some((b) => typeof b !== "boolean") ||
		[r.environment, r.selection, r.digest].some((key) => !/^[a-f0-9]{64}$/.test(key)) ||
		[r.provider, r.platform, r.packageRoot, r.toolVersion].some(
			(label) => typeof label !== "string" || cleanLabel(label) !== label,
		) ||
		(r.snapshot !== undefined && !/^coverage:v1:[a-f0-9]{64}$/.test(r.snapshot)) ||
		(r.evidence !== undefined && !/^quality:v1:[a-f0-9]{64}$/.test(r.evidence)) ||
		[r.task, r.specification].some((id) => id !== undefined && !/^[\w.-]+$/.test(id)) ||
		(r.complete && (!["passed", "failed"].includes(r.status) || !(r.counts.passed || r.counts.failed))) ||
		!Array.isArray(r.cases) ||
		r.cases.length > 10000 ||
		!r.counts ||
		outcomes.some((k) => !Number.isSafeInteger(r.counts[k]) || r.counts[k] < 0) ||
		duration(r.durationMs) === undefined
	)
		throw Error("Invalid test result");
	const seen = new Set<string>();
	const available = { ...r.counts };
	for (const c of r.cases) {
		if (
			!/^[a-f0-9]{64}$/.test(c.id) ||
			seen.has(c.id) ||
			cleanLabel(c.name) !== c.name ||
			cleanLabel(c.suite) !== c.suite ||
			typeof c.duplicate !== "boolean" ||
			!Number.isSafeInteger(c.retries) ||
			c.retries < 0 ||
			!c.attempts.length ||
			c.attempts.length > 32 ||
			c.attempts.some((a) => !outcomes.includes(a.outcome) || (a.ms !== undefined && duration(a.ms) === undefined)) ||
			--available[c.attempts.at(-1)?.outcome ?? "error"] < 0
		)
			throw Error("Invalid case identity or outcome");
		seen.add(c.id);
	}
	return r;
}
