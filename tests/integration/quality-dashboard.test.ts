import { afterEach, beforeEach, expect, it } from "bun:test";
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { DevKitServer } from "../../src/app/api/index.ts";
import { Core } from "../../src/app/devkit.ts";
import { openTools } from "../../src/app/mcp/tools.ts";
import { compareFiles } from "../../src/features/code-quality/domain/comparison.ts";
import { coverageHierarchy, normalizeSearch, rankMatches } from "../../src/features/code-quality/domain/explorer.ts";
import { testAnalytics } from "../../src/features/code-quality/domain/test-analytics.ts";
import { cases, samples, validateRun } from "../../src/features/code-quality/domain/test-results.ts";
import { analyzeHistory } from "../../src/features/code-quality/services/analyze-history.ts";
import { coverageStore, runQuality, saveNative } from "../../src/features/code-quality/services/application.ts";
import { sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { qualityQuery } from "../../src/features/code-quality/services/dashboard.ts";
import { saveCampaign } from "../../src/features/code-quality/services/snapshots.ts";
import { saveTests } from "../../src/features/code-quality/services/test-store.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createTestDirOutsideRepository, safeCleanup } from "../support/test-utils.ts";

let root: string;
let core: Core;
const write = (path: string, text: string) => Bun.write(join(root, path), text);
beforeEach(async () => {
	root = await realpath(await createTestDirOutsideRepository("quality-dashboard"));
	await write("devkit/config.yml", "project_name: Native\ndevkit_data_version: " + DEVKIT_DATA_VERSION + "\n");
	core = new Core(root, { enableWatchers: false });
	await $`git init -q`.cwd(root).quiet();
});
afterEach(() => safeCleanup(root));
async function commit() {
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false -c user.name=Fixture -c user.email=test@example.org commit -qm fixture`
		.cwd(root)
		.quiet();
}
const signal = new AbortController().signal;

const query = (filters: Record<string, string>) => qualityQuery(core, filters, signal);
it("ranks canonical paths and bounds depth without dropping measured units", () => {
	expect(normalizeSearch(".\\src\\lib.ts")).toBe("src/lib.ts");
	expect(rankMatches(["src/old-lib.ts", "src/library", "src/lib", "lib"], "lib")).toEqual([
		"lib",
		"src/lib",
		"src/library",
		"src/old-lib.ts",
	]);
	const files = Array.from({ length: 90 }, (_, i) => ({
		path: "a/b/c/d/e/f/g/" + i + ".ts",
		total: { found: 2, hit: 1 },
		state: "partial",
		semantics: "",
		points: [],
		module: ".",
		pkg: ".",
	}));
	const chart = coverageHierarchy(files, "");
	expect(chart[0]).toMatchObject({ name: "a", found: 180, hit: 90, percent: 50 });
	let layer = chart;
	for (let i = 0; i < 6; i++) layer = layer[0]?.children ?? [];
	expect(layer).toHaveLength(0);
	expect(coverageHierarchy(files, "a/b/c/d/e/f/")[0]?.children).toHaveLength(8);
	expect(
		coverageHierarchy(
			files.map((f) => ({ ...f, total: undefined, state: "unmeasured" })),
			"",
		),
	).toEqual([]);
});
it("keeps case identity, timings and opaque retries separate from flaky observations", () => {
	const go = samples("go", JSON.stringify({ Test: "TestX/case1", Action: "pass", Elapsed: 0.014, Package: "pkg" }));
	const duplicate = cases("scope", [...go, ...go, { name: "token=do-not-store", suite: "pkg", outcome: "failed" }]);
	expect(duplicate[0]?.attempts[0]?.ms).toBe(14);
	expect(duplicate[0]?.id).not.toBe(duplicate[1]?.id);
	expect(duplicate[0]?.duplicate).toBe(true);
	expect(duplicate[2]?.name).toBe("[redacted]");
	expect(cases("scope", go)[0]?.id).toBe(duplicate[0]?.id);
	const v = samples(
		"vitest-v8",
		JSON.stringify({
			testResults: [
				{
					name: "/private/pkg/s.test.js",
					assertionResults: [
						{ ancestorTitles: ["suite"], title: "case 2", retryCount: 2, status: "passed", duration: 76 },
					],
				},
			],
		}),
	);
	expect(cases("scope", v)[0]).toMatchObject({ retries: 2, name: "case 2", suite: "s.test.js › suite" });
});
it("uses validated runs, excludes incomplete, retried, dirty or incompatible observations from flakiness", async () => {
	await write("x.test.ts", 'import {test, expect} from "bun:test";test("fails",()=>expect(1).toBe(2));');
	await commit();
	const result = await runQuality(core, { provider: "test", allowExecution: true, file: "x.test.ts" }, signal);
	expect(result.status).toBe("failed");
	const store = await coverageStore(core, signal, "tests");
	try {
		const id = await saveTests(core, result, signal);
		expect(id).toBeTruthy();
		const q = await query({ view: "tests" });
		if (q.view !== "tests" || !q.tests) throw Error("Missing failure");
		expect(q.tests.run.counts.failed).toBe(1);
		expect(q.tests.run.evidence).toBeUndefined();
		const r = validateRun((await store.inspect(String(id))).payload.run);
		expect(r.cases).toHaveLength(1);
		const pass = validateRun({
			...r,
			counts: { ...r.counts, failed: 0, passed: 1 },
			status: "passed",
			cases: r.cases.map((c) => ({ ...c, attempts: [{ outcome: "passed" }] })),
		});
		const analyze = (third: typeof r) =>
			testAnalytics(
				[r, pass, third].map((run, i) => ({ id: String(i), run, at: "now" })),
				{},
				0,
				1,
			)?.rows[0];
		expect(analyze(r)).toMatchObject({ flaky: true, recurring: true, regression: true });
		const sample = { suite: "s", name: "same", outcome: "failed" as const };
		const prior = { ...r, cases: cases("scope", [sample]) };
		const results = (run: typeof r, state?: string) =>
			testAnalytics(
				[run, prior, prior].map((run, i) => ({ run, id: String(i), at: "now" })),
				{ case: prior.cases[0]?.id, state },
				0,
				5,
			);
		expect(results(prior, "recurring")?.total).toBe(1);
		for (const override of [
			{ complete: false },
			{ truncated: true },
			{ cases: cases("scope", [{ ...sample, retries: 1 }]) },
		]) {
			const current = { ...prior, ...override };
			expect(results(current)?.detail).toMatchObject({
				failures: 2,
				recurring: false,
				regression: false,
				flaky: false,
			});
			expect(results(current, "recurring")?.total).toBe(0);
		}
		for (const override of [{ environment: "a".repeat(64) }, { selection: "b".repeat(64) }])
			expect(results({ ...prior, ...override })?.detail).toMatchObject({ failures: 1, recurring: false });
		const duplicates = results({ ...prior, cases: cases("scope", [sample, sample]) });
		expect(duplicates?.detail).toMatchObject({
			duplicate: true,
			failures: 0,
			comparable: 0,
			history: [],
			recurring: false,
		});
		expect(duplicates?.rows.every((c) => !c.recurring && !c.failures)).toBe(true);
		for (const override of [
			{ complete: false },
			{ environment: "a".repeat(64) },
			{ dirty: true },
			{ selection: "b".repeat(64) },
			{ revision: "b".repeat(40) },
			{ cases: r.cases.map((c) => ({ ...c, retries: 1 })) },
		])
			expect(analyze({ ...r, ...override })?.flaky).toBe(false);
		expect(() => validateRun({ ...r, cases: [...r.cases, ...r.cases] })).toThrow();
		expect(() => validateRun({ ...r, counts: { ...r.counts, failed: 0 } })).toThrow();
	} finally {
		await safeCleanup(store.folder);
	}
});
it("bounds long case histories and rejects damaged test blobs even on a warm query", async () => {
	await write("probe.test.ts", 'import {test} from "bun:test";test("probe",()=>{});');
	await commit();
	const result = await runQuality(core, { provider: "test", allowExecution: true, file: "probe.test.ts" }, signal);
	const store = await coverageStore(core, signal, "tests");
	try {
		const id = await saveTests(core, result, signal);
		if (!id) throw Error("Expected a recorded test");
		const record = await store.inspect(id);
		const r = validateRun(record.payload.run);
		const suite = cases(
			"many",
			Array.from({ length: 10000 }, (_, i) => ({ suite: "stable", name: "parameter " + i, ms: i, outcome: "passed" })),
		);
		const run = validateRun({ ...r, cases: suite, counts: { ...r.counts, passed: suite.length } });
		const points = Array.from({ length: 40 }, (_, i) => ({ run, id: String(i), at: "now" }));
		const page = testAnalytics(points, { case: suite[9999]?.id }, 0, 30);
		expect(page?.total).toBe(10000);
		expect(page?.rows).toHaveLength(30);
		expect(page?.rows[0]?.ms).toBe(9999);
		expect(page?.detail?.history).toHaveLength(40);
		expect(JSON.stringify(page).length).toBeLessThan(512 * 1024);
		expect((await query({ view: "tests", run: id })).view).toBe("tests");
		const blob = join(store.folder, record.manifest.normalized.digest + ".blob");
		const saved = await Bun.file(blob).text();
		await Bun.write(blob, "!" + saved.slice(1));
		await expect(query({ view: "tests", run: id })).rejects.toThrow("Damaged");
	} finally {
		await safeCleanup(store.folder);
	}
});
it("shares a bounded, owner-checked observation across CLI, MCP and browser with digest-bound historical source", async () => {
	const code = "export const id=(a:number)=>a+1;\n";
	await write("src/lib.ts", code);
	await write(
		"x.test.ts",
		'import {test,expect} from "bun:test";import {id} from "./src/lib.ts";test("plus one",()=>expect(id(3)).toBe(4));',
	);
	await commit();
	const tests = await coverageStore(core, signal, "tests");
	const history = await coverageStore(core, signal);
	const server = new DevKitServer(root);
	try {
		expect((await query({})).view).toBe("empty");
		expect(await Bun.file(join(history.folder, "index.json")).exists()).toBe(false);
		const result = await runQuality(
			core,
			{ provider: "test", allowExecution: true, file: "x.test.ts", coverage: true, persistCoverage: true },
			signal,
		);
		expect(result.status).toBe("passed");
		const snapshot = await saveNative(core, result, signal);
		const run = await saveTests(core, result, signal, snapshot);
		const filters = { view: "tests", limit: "1" };
		const testsPage = await query(filters);
		expect(testsPage).toMatchObject({
			view: "tests",
			tests: { run: { id: run, snapshot, individual: 1 }, rows: [{ name: "plus one" }] },
		});
		const plain = JSON.parse(JSON.stringify(testsPage));
		const cli = await $`bun ${getTestCliPath()} quality query --filters ${JSON.stringify(filters)} --json`
			.cwd(root)
			.quiet();
		expect(cli.json()).toEqual(plain);
		const mcp = await openTools(root, ".", []);
		expect(
			JSON.parse(
				JSON.stringify(await mcp.call("quality_query", { scope: ".", query: JSON.stringify(filters) }, signal)),
			),
		).toEqual(plain);
		await server.start(0, false);
		const url = "http://127.0.0.1:" + server.getPort() + "/api/quality?";
		const response = await fetch(url + new URLSearchParams(filters));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(plain);
		expect((await fetch(url + "view=tests&view=gates")).status).toBe(400);
		const grouped = await query({ view: "changes", snapshot, group: "findings", limit: "1" });
		expect(grouped).toMatchObject({ view: "changes", filePage: { total: expect.any(Number) } });
		await expect(query({ view: "changes", snapshot, group: "findings", findingOffset: "-1" })).rejects.toThrow();
		const page = await query({ snapshot, group: "file", search: "lib.ts", limit: "1" });
		if (page.view !== "coverage") throw Error();
		expect(page.breakdown.total).toBe(1);
		expect(page.breakdown.rows[0]?.hit).toBeGreaterThan(0);
		expect(page.breakdown.rows[0]?.hit).toBe(page.breakdown.subtotal.hit);
		expect(page.breakdown.chart[0]?.found).toBe(page.breakdown.subtotal.found);
		const narrowed = await query({ snapshot, search: "SRC\\lib", path: "src", group: "file", limit: "1" });
		expect(narrowed).toMatchObject({
			view: "coverage",
			breakdown: { suggestions: ["src/lib.ts"], total: 1, subtotal: { hit: page.breakdown.subtotal.hit } },
		});
		const emptyFilters: Record<string, string>[] = [{ state: "excluded" }, { path: "another" }, { search: "no-match" }];
		for (const filter of emptyFilters) {
			expect(await query({ snapshot, search: "lib", ...filter })).toMatchObject({
				breakdown: { total: 0, suggestions: [], chart: [], subtotal: { found: 0, percent: null } },
			});
		}
		for (const view of ["providers", "configuration", "gates", "changes"] as const)
			expect((await query({ view, snapshot })).view).toBe(view);
		const source = { snapshot, file: "src/lib.ts", limit: "1" };
		await write(source.file, "unrelated();");
		expect(await query(source)).toMatchObject({
			view: "source",
			source: { rows: [{ text: code.trim(), state: "covered" }] },
		});
		await write("src/devkit/config.yml", await Bun.file(join(root, "devkit/config.yml")).text());
		expect(await query(source)).toMatchObject({ view: "source", source: undefined });
		await expect(query({ file: "../other.ts" })).rejects.toThrow();
		await write("devkit/quality.json", "{");
		expect((await query({ view: "configuration" })).view).toBe("invalid");
		await expect(query({ limit: "61" })).rejects.toThrow();
		await expect(qualityQuery(core, {}, AbortSignal.abort())).rejects.toThrow();
	} finally {
		await server.stop();
		await safeCleanup(tests.folder);
		await safeCleanup(history.folder);
	}
});

async function nativeCampaign() {
	await write("lib.ts", "export const x=1;\n");
	await write(
		"x.test.ts",
		'import {test,expect} from "bun:test";import {x} from "./lib.ts";test("one",()=>expect(x).toBe(1));',
	);
	await commit();
	const native = await runQuality(
		core,
		{ provider: "test", allowExecution: true, file: "x.test.ts", coverage: true, persistCoverage: true },
		signal,
	);
	const report = native.inventory?.campaign;
	const lcov = native.coverage?.lcov;
	if (!report || !lcov || !native.policyDigest || !native.revision) throw Error("Missing fixture");
	const capture = {
		raw: new Map([[sha256(lcov), lcov]]),
		configuration: "a".repeat(64),
		policy: native.policyDigest,
		evidence: native.evidence.reference,
		excluded: [],
		native,
	};
	return { report, capture, revision: native.revision };
}

it("does not connect dirty, differently configured or incomplete coverage observations", async () => {
	const store = await coverageStore(core, signal);
	try {
		const { report, capture, revision } = await nativeCampaign();
		const dirty = await saveCampaign(
			core,
			report,
			{ ...capture, native: { ...capture.native, revision: { ...revision, dirty: true } } },
			signal,
		);
		const config = await saveCampaign(core, report, { ...capture, configuration: "b".repeat(64) }, signal);
		const missing = await saveCampaign(
			core,
			{ ...report, status: "partial", missing: report.campaign.expected },
			capture,
			signal,
		);
		const snapshot = await saveCampaign(core, report, capture, signal);
		const page = await query({ snapshot });
		if (page.view !== "coverage") throw Error();
		expect(page.trend.find((p) => p.id === snapshot)?.percent).toBe(100);
		for (const [id, reason] of [
			[dirty, "dirty-worktree"],
			[config, "configuration"],
			[missing, "incomplete-campaign"],
		] as const) {
			expect((await analyzeHistory(core, { history: "compare", baseline: id, snapshot }, signal)).reason).toBe(reason);
			expect(page.trend.find((p) => p.id === id)).toMatchObject({ percent: null, reason });
		}
	} finally {
		await safeCleanup(store.folder);
	}
});

it("pages 10001, 50000 and 100000 files independently from bounded analysis findings", async () => {
	const store = await coverageStore(core, signal);
	try {
		const { report, capture } = await nativeCampaign();
		const excluded = Array.from({ length: 100000 }, (_, i) => ({
			path: "large/" + (i < 50000 ? "first/" : "") + (i < 10001 ? "part/" : "") + String(i).padStart(6, "0") + ".ts",
			reason: "fixture",
		}));
		const snapshot = await saveCampaign(core, report, { ...capture, excluded }, signal);
		for (const [path, total] of [
			["large/first/part", 10001],
			["large/first", 50000],
			["large", 100000],
		] as const) {
			const offset = Math.floor((total - 1) / 30) * 30;
			const page = await query({ snapshot, group: "file", path, offset: String(offset) });
			if (page.view !== "coverage") throw Error();
			expect(page.breakdown.total).toBe(total);
			expect(page.breakdown.rows).toHaveLength(total - offset);
			expect(page.breakdown.subtotal.files).toBe(total);
		}
		const deep = await query({ snapshot, group: "file", path: "large", offset: "10020" });
		if (deep.view !== "coverage") throw Error();
		expect(deep.breakdown.rows).toHaveLength(30);
		expect(deep.breakdown.rows[0]?.name).toBe("large/060020.ts");
		await expect(analyzeHistory(core, { history: "analyze", snapshot, offset: 10020 }, signal)).rejects.toThrow(
			"Invalid analysis",
		);
		await expect(query({ snapshot, view: "changes", offset: "10020" })).rejects.toThrow();
		await expect(query({ snapshot, offset: "1000001" })).rejects.toThrow();
	} finally {
		await safeCleanup(store.folder);
	}
});

it("groups all findings before filtering and paginating files and detail lines independently", () => {
	const files = new Map(
		["src/a.ts", "src/b.ts", "src/c.ts"].map((path, i) => {
			const found = i + 3;
			return [
				path,
				{
					path,
					module: ".",
					pkg: ".",
					semantics: "",
					state: "uncovered",
					total: { hit: 0, found },
					points: Array.from({ length: found }, (_, j) => ({ key: String(j), line: j + 1, weight: 1, hit: false })),
				},
			];
		}),
	);
	const selection = { offset: 0, limit: 1, findingOffset: 0 };
	const read = (
		params: Partial<typeof selection> & { path?: string; search?: string; sort?: string; direction?: string },
	) =>
		compareFiles(files, undefined, undefined, undefined, {
			level: "repository",
			offset: 0,
			limit: 1,
			filePage: { ...selection, ...params },
		});
	const first = read({});
	expect(first.findings).toHaveLength(1);
	expect(first.findingCount).toBe(12);
	expect(first.filePage).toMatchObject({ total: 3, rows: [{ path: "src/c.ts", count: 5 }] });
	expect(
		read({ offset: 1, path: "src/b.ts", findingOffset: 2 }).filePage?.rows[0]?.details?.map((f) => f.line),
	).toEqual([3]);
	expect(read({ search: "SRC\\a" }).filePage?.total).toBe(1);
	expect(read({ sort: "path", direction: "asc" }).filePage?.rows[0]?.path).toBe("src/a.ts");
	expect(read({ search: "missing" }).filePage?.total).toBe(0);
});
