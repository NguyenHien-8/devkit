import type { TestCase, TestRun } from "./test-results.ts";
export type TestPoint = { id: string; at: string; run: TestRun };
function status(c: TestCase) {
	return c.attempts.at(-1)?.outcome;
}
export function testSummary({ run: r, id, at }: TestPoint) {
	const { cases, ...details } = r;
	const c = r.counts;
	const executed = c.passed + c.failed;
	return {
		...details,
		id,
		at,
		total: executed + c.skipped + c.todo + c.error,
		passRate: executed && r.complete ? (100 * c.passed) / executed : null,
		individual: cases.length,
	};
}
export function testAnalytics(
	points: TestPoint[],
	query: { search?: string; state?: string; sort?: string; direction?: string; suite?: string; case?: string },
	offset: number,
	limit: number,
) {
	const current = points[0];
	if (!current) return;
	const { run: r } = current;
	const comparable = points.filter(
		({ run: t }) => t.complete && !t.truncated && t.environment === r.environment && t.selection === r.selection,
	);
	const index = new Map<
		string,
		Array<{ id: string; at: string; outcome: ReturnType<typeof status>; ms?: number; revision: string; dirty: boolean }>
	>();
	for (const { id, at, run } of comparable)
		for (const c of run.cases) {
			if (c.duplicate || c.retries || !["passed", "failed"].includes(status(c) ?? "")) continue;
			const list = index.get(c.id) ?? [];
			list.push({ id, at, outcome: status(c), ms: c.attempts.at(-1)?.ms, revision: run.revision, dirty: run.dirty });
			index.set(c.id, list);
		}
	const suites = new Map<string, number>();
	const cases = r.cases.map((c) => {
		suites.set(c.suite, (suites.get(c.suite) ?? 0) + 1);
		// The first duplicate shares the ID of a formerly unique case.
		const history = c.duplicate ? [] : (index.get(c.id) ?? []);
		const same = history.filter((p) => !p.dirty && p.revision === r.revision);
		const failures = history.filter((p) => p.outcome === "failed").length;
		const valid = history[0]?.id === current.id;
		const flaky =
			valid &&
			!r.dirty &&
			same.length >= 3 &&
			same.some((p) => p.outcome === "failed") &&
			same.some((p) => p.outcome === "passed");
		const regression = valid && status(c) === "failed" && history[1]?.outcome === "passed";
		return {
			...c,
			outcome: status(c),
			ms: c.attempts.at(-1)?.ms,
			failures,
			regression,
			flaky,
			recurring: valid && failures >= 2,
			comparable: history.length,
			history: c.id === query.case ? history : undefined,
		};
	});
	const detail = cases.find((c) => c.id === query.case);
	const filtered = cases.filter(
		(c) =>
			(!query.suite || c.suite === query.suite) &&
			(!query.search || (c.name + " " + c.suite).toLowerCase().includes(query.search.toLowerCase())) &&
			(!query.state ||
				c.outcome === query.state ||
				(query.state === "flaky" && c.flaky) ||
				(query.state === "regression" && c.regression) ||
				(query.state === "recurring" && c.recurring)),
	);
	const sign = query.direction === "asc" ? 1 : -1;
	filtered.sort(
		(a, b) =>
			sign *
				(query.sort === "name"
					? a.name.localeCompare(b.name)
					: query.sort === "failures"
						? a.failures - b.failures
						: (a.ms ?? -1) - (b.ms ?? -1)) || a.id.localeCompare(b.id),
	);
	return {
		run: testSummary(current),
		suites: [...suites].slice(0, 100),
		suiteCount: suites.size,
		detail,
		total: filtered.length,
		rows: filtered.slice(offset, offset + limit),
		breakdown: Array.from(new Set(points.map((p) => p.run.provider + " · " + p.run.platform)), (key) => ({
			key,
			runs: points.filter((p) => p.run.provider + " · " + p.run.platform === key).length,
		})),
		trend: points.map(testSummary),
	};
}
