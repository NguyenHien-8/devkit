import { expect, it } from "bun:test";
import { link, mkdtemp, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type FileMetric, levels, summary } from "../../src/features/code-quality/domain/analytics.ts";
import { aggregateCoverage, type Campaign, type Origin } from "../../src/features/code-quality/domain/campaign.ts";
import { compareFiles } from "../../src/features/code-quality/domain/comparison.ts";
import { originalLine, removed } from "../../src/features/code-quality/domain/correspondence.ts";
import { coverageReport } from "../../src/features/code-quality/domain/coverage.ts";
import { assessCoverage } from "../../src/features/code-quality/domain/coverage-gates.ts";
import {
	parseCoverage,
	ReportError,
	type ReportFormat,
	readCoverage,
	reportBudget,
	validateLocations,
} from "../../src/features/code-quality/domain/coverage-readers.ts";
import { renderCoverage } from "../../src/features/code-quality/domain/coverage-render.ts";
import { filename, retentionPlan, snapshotPrefix } from "../../src/features/code-quality/domain/history.ts";
import { packageOf, productionFiles, sourceInventory } from "../../src/features/code-quality/domain/inventory.ts";
import {
	effectiveGates,
	evaluate,
	sourceKey,
	validateProfiles,
} from "../../src/features/code-quality/domain/policy.ts";
import { mapLines } from "../../src/features/code-quality/domain/source-map.ts";
import { pathResolver } from "../../src/features/code-quality/domain/source-path.ts";
import { artifact, artifactChunks } from "../../src/features/code-quality/services/artifact.ts";
import { createReportFolder } from "../../src/features/code-quality/services/collect.ts";
import { readPolicy } from "../../src/features/code-quality/services/project.ts";

const fixture = async (name: string) =>
	Bun.file(join(import.meta.dir, "../fixtures/native-reports", name + ".txt")).text();
it("weights units, preserves persistent gaps and refuses mismatched checksum and scope attribution", () => {
	const record = (path: string, weight: number, hit: boolean, key = ""): FileMetric => ({
		path,
		pkg: "pkg",
		module: "module",
		state: hit ? "covered" : "uncovered",
		semantics: "same",
		total: { found: weight, hit: hit ? weight : 0 },
		points: [{ line: 1, weight, hit, key }],
	});
	const files = (...rows: FileMetric[]) => new Map(rows.map((f) => [f.path, f]));
	const a = record("pkg/a", 1, true);
	const b = record("pkg/b", 9, false);
	const next = files(a, b);
	expect(summary(next).percent).toBe(10);
	for (const level of levels) {
		const opts = { level, limit: 1, offset: 0 };
		const same = compareFiles(next, next, undefined, undefined, opts);
		expect(same.totals).toMatchObject({ state: "unchanged", persistent: 9, percentagePoints: 0 });
		expect(same.groupCount).toBe(level === "file" ? 2 : 1);
		expect(same.findings[0]?.kind).toBe("persistent");
		for (const old of [record("pkg/a", 1, true, "other"), { ...a, pkg: "different" }]) {
			const changed = compareFiles(files(record("pkg/a", 1, false)), files(old), undefined, undefined, opts);
			expect(changed.totals).toMatchObject({ state: "incomparable", lost: 0, percentagePoints: null });
		}
	}
	const change = { from: a.path, path: a.path, type: "A", binary: false, ambiguous: false, hunks: [] };
	const diff = { base: "a", candidate: "b", changes: new Map([[a.path, change]]) };
	const options = { level: "repository", limit: 2, offset: 0 } as const;
	for (const reason of ["verification", "incomplete-campaign", "divergent-history"]) {
		const result = compareFiles(next, undefined, diff, reason, options);
		expect(result.patch).toMatchObject({ status: "unresolved", percent: null });
		expect(result.totals.introduced).toBe(0);
	}
	expect(
		compareFiles(
			files({ ...a, state: "unsupported", total: undefined, points: [] }),
			undefined,
			diff,
			undefined,
			options,
		).patch?.status,
	).toBe("unresolved");
});
it("maps deletion and insertion boundaries without counting adjacent unchanged lines", () => {
	const c = {
		from: "a",
		path: "b",
		type: "R",
		binary: false,
		ambiguous: false,
		hunks: [
			{ old: 1, removed: 1, start: 1, count: 0 },
			{ old: 4, removed: 0, start: 3, count: 2 },
		],
	};
	expect([1, 2, 3, 4, 5].map((n) => originalLine(c, n))).toEqual([2, 3, null, null, 4]);
	expect(originalLine(c, 2, 4)).toBeNull();
	expect([1, 2, 3, 4].map((n) => removed(c, n))).toEqual([true, false, false, false]);
});
it("rejects foreign history versions, unsafe IDs and unbounded cleanup requests", () => {
	for (const id of [
		"coverage:v2:" + "a".repeat(64),
		snapshotPrefix + "../" + "1".repeat(61),
		snapshotPrefix + "a".repeat(65),
	]) {
		expect(() => filename(id)).toThrow("Invalid coverage");
	}
	for (const limit of [-1, 0.5, Number.POSITIVE_INFINITY, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
		expect(() => retentionPlan([], new Map(), new Set(), { maxDays: limit }, 0)).toThrow();
	}
});
it("detects seven native reports and keeps binary observations distinct from counts", async () => {
	const parsed = async (name: string, format: ReportFormat, source: string) => {
		const raw = await fixture(name);
		const selected = parseCoverage(format, raw);
		expect(selected).toEqual(parseCoverage("auto", raw));
		expect(selected).toMatchObject({ format, modelVersion: 1 });
		expect(() => parseCoverage(format === "go" ? "lcov" : "go", raw)).toThrow(/Conflicting/);
		const file = selected.files[0];
		if (!file) throw new Error("Missing file");
		validateLocations(file, await fixture(source));
		return file;
	};
	const bun = await parsed("lcov.info", "lcov", "sample.js");
	const js = await parsed("istanbul.json", "istanbul", "sample.js");
	expect(js.lines).toEqual(bun.lines);
	expect(js.totals).toMatchObject({ branches: { found: 2, hit: 1 }, statements: { found: 2, hit: 2 } });
	expect(js.events?.find((e) => e.kind === "functions")).toMatchObject({ hits: 1, start: { line: 1, column: 19 } });
	const py = await parsed("coverage.json", "coverage.py", "sample.py");
	const cob = await parsed("coverage.xml", "cobertura", "sample.py");
	expect([...py.lines.entries()].sort()).toEqual([...cob.lines].map(([k, v]) => [k, Boolean(v)]));
	expect(py.events).toContainEqual(expect.objectContaining({ kind: "arcs", target: 4, covered: false }));
	expect(cob.totals?.branches).toEqual({ found: 2, hit: 1 });
	const java = await parsed("jacoco.xml", "jacoco", "Sample.java");
	expect(java.totals).toMatchObject({ methods: { found: 3, hit: 2 }, instructions: { found: 13, hit: 9 } });
	expect(java.lines.get(1)).toBe(false);
	const blocks = await parsed("go.out", "go", "sample.go");
	expect(blocks.lines.size).toBe(0);
	expect(blocks.totals?.statements).toEqual({ found: 3, hit: 2 });
	expect(blocks.events?.[0]).toMatchObject({ start: { line: 2, column: 25 }, weight: 1 });
	const rust = await parsed("llvm.json", "llvm", "sample.rs");
	expect(rust.lines.size).toBe(0);
	expect(rust.totals?.regions).toEqual({ found: 8, hit: 7 });
	expect(rust.events?.filter((e) => e.kind === "segments")).toHaveLength(16);
	expect(rust.events?.filter((e) => e.kind === "functions")).toHaveLength(2);
});
it("rejects ambiguous formats, duplicate members, invalid coordinates, unsafe XML and exhausted budgets", async () => {
	const js = await fixture("istanbul.json");
	const py = await fixture("coverage.json");
	const java = await fixture("jacoco.xml");
	const rust = await fixture("llvm.json");
	for (const raw of [
		"",
		"{}",
		'{"meta":{},"files":{},"type":"llvm.coverage.json.export"}',
		js.replace('"s":', '"s":{},"s":'),
		js.replace('"line":1', '"line":0'),
		js.replace('"b":{"0":[1,0]}', '"b":{"0":[1]}'),
		py.replace('"format": 3', '"format": 12'),
		py.replace('"missing_lines": [4]', '"missing_lines": [1]'),
		java.replace("report.dtd", "file:///private"),
		java.replace('mi="3"', 'mi="2"'),
		rust.replace('"version":"3.1.0"', '"version":"99"'),
		rust.replace('"count":8', '"count":9'),
		"mode: set\nx:1.1,1.4 1 2",
		"mode: atomic\nx:2.1,1.4 1 0",
		"mode: count\nx:1.1,1.4 1 9007199254740992",
	]) {
		expect(() => parseCoverage("auto", raw)).toThrow(ReportError);
	}
	expect(() => parseCoverage("auto", '{"x":' + "[".repeat(70))).toThrow(/resource-limit/);
	expect(() => parseCoverage("auto", js, { ...reportBudget(), files: 1, units: 1 })).toThrow(/resource-limit/);
	const file = readCoverage("go", "mode: atomic\nC:\\src\\a.go:1.1,1.90 5 0")[0];
	if (!file) throw new Error("Missed Go block");
	expect(file.totals?.statements).toEqual({ found: 5, hit: 0 });
	expect(() => validateLocations(file, "short")).toThrow(/Column/);
});
it("retains aggregate counters without fabricating line units or combining anonymous overlaps", () => {
	const totals = "SF:entry.js\nBRF:2\nBRH:1\nLF:7\nLH:3\nend_of_record\n";
	const a = part("one", totals);
	const b = part("two", totals);
	const only = aggregateCoverage({ ...campaign, expected: ["one"] }, inventory, [a]);
	expect(only).toMatchObject({
		status: "complete",
		nativeFiles: 1,
		measured: 0,
		totals: { lines: 0, covered: 0 },
		lineExport: "incomplete",
	});
	expect(only.lcov).toBeUndefined();
	expect(only.units[0]?.totals?.lines).toEqual({ found: 7, hit: 3 });
	expect(aggregateCoverage(campaign, inventory, [a, b]).incompatible).toEqual(["src/entry.js"]);
});

it("preserves empty overlapping sources, per-pass totals and strict native line eligibility", () => {
	const aliases = "TN:core\nSF:src/f.ts\nVER:one\nFNL:0,1,3\nFNA:0,0,f\nFNA:0,3,g\nFNF:1\nFNH:1\nend_of_record\n";
	expect(readCoverage("lcov", aliases)[0]).toMatchObject({
		sourceVersion: "one",
		functionTotals: { found: 1, hit: 1 },
		events: [{ hits: 0 }, { hits: 3 }],
	});
	expect(() => readCoverage("lcov", aliases.replace("3,g", "3,f"))).toThrow();
	const branch = part("one", "SF:x.js\nBRDA:1,0,0,0\nBRF:1\nBRH:0\nend_of_record\n");
	expect(aggregateCoverage({ ...campaign, expected: ["one"] }, inventory, [branch])).toMatchObject({
		status: "complete",
		measured: 0,
		branches: { found: 1, hit: 0 },
	});
	expect(() => coverageReport("SF:x.js\nLF:3\nLH:2\nend_of_record\n")).toThrow(/identifiable/);
	const empty = readCoverage("lcov", "SF:src/pending.js\nLF:0\nLH:0\nend_of_record\n")[0];
	if (!empty) throw new Error("Missing zero record");
	const parts = ["one", "two"].map((scope) => {
		const p = part(scope, "SF:x.js\nFNF:1\nFNH:1\nDA:1,1\nLF:1\nLH:1\nend_of_record\n");
		p.files.push({ ...empty, content: "d".repeat(64) });
		return p;
	});
	const result = aggregateCoverage(campaign, inventory, parts);
	expect(result.status).toBe("complete");
	expect(result.functions).toBeUndefined();
	expect(result.units[0]?.observations?.map((o) => o.functionTotals?.hit)).toEqual([1, 1]);
});
it("keeps native semantics and bounds hostile metadata across reports", async () => {
	const combos = await fixture("go.out");
	expect(parseCoverage("auto", combos.replace("count", "set")).files[0]?.mode).toBe("set");
	const java = await fixture("jacoco.xml");
	expect(() =>
		parseCoverage(
			"auto",
			java.replace('missed="3"', 'missed="4"').replace('missed="4" covered="9"', 'missed="5" covered="9"'),
		),
	).toThrow();
	const llvm = JSON.parse(await fixture("llvm.json"));
	const data = llvm.data[0];
	const record = data.files[0];
	const arms = [1, 32, 1, 33, 1, 0, 0, 0, 4];
	record.branches = [arms];
	data.functions[1].branches = [[...arms]];
	data.totals.branches = record.summary.branches = { count: 2, covered: 1, notcovered: 1, percent: 50 };
	const combined = parseCoverage("auto", JSON.stringify(llvm));
	expect(combined.files[0]?.events?.filter((e) => e.kind === "branches").map((e) => e.hits)).toEqual([1, 0]);
	data.functions[1].branches[0][4] = 2;
	expect(() => parseCoverage("auto", JSON.stringify(llvm))).toThrow(/Conflicting/);
	data.functions[1].branches[0][4] = 1;
	const regions = llvm.data[0].functions[0].regions;
	regions[1] = regions[0];
	expect(() => parseCoverage("auto", JSON.stringify(llvm))).toThrow(/Duplicate/);
	const empty = JSON.parse(await fixture("llvm.json"));
	const batch = empty.data[0];
	batch.functions = [];
	const item = batch.files[0];
	item.segments = [[1, 1, 0, false, false, false]];
	for (const key of Object.keys(batch.totals))
		batch.totals[key] = item.summary[key] = { count: 0, covered: 0, percent: 0 };
	const sample = part("one", native);
	const none = parseCoverage("auto", JSON.stringify(empty)).files;
	expect(
		aggregateCoverage({ ...campaign, expected: ["one"] }, inventory, [
			{
				origin: { ...sample.origin, format: "llvm" },
				files: none.map((f) => ({ ...f, path: "src/entry.js", content: "a".repeat(64) })),
			},
		]).status,
	).toBe("invalid");
	const body = await fixture("coverage.xml");
	const budget = reportBudget();
	budget.files = 1;
	parseCoverage("auto", body, budget);
	expect(() => parseCoverage("auto", body, budget)).toThrow(/resource-limit/);
	const xml = body.replace("/>", '><conditions><condition number="0" type="jump" coverage="50%"/></conditions></line>');
	expect(() => parseCoverage("auto", xml)).toThrow();
	const conditions = body.replace(
		'missing-branches="4"/>',
		'missing-branches="4"><conditions><condition number="0" type="jump" coverage="50%"/></conditions></line>',
	);
	expect(parseCoverage("auto", conditions).files[0]?.events?.at(-1)).toMatchObject({ kind: "conditions", percent: 50 });
});

const native =
	"TN:\r\nSF:scripts\\release\\product-version.cjs\r\nFN:6,productVersion\nFNDA:0,productVersion\nFNF:1\nFNH:0\nBRDA:1,0,0,1\nBRDA:20,1,0,0\nBRF:2\nBRH:1\nDA:1,1\nDA:2,0\nLH:1\nLF:2\nend_of_record\n";
it("preserves Node/V8 identities, LCOV checksums and unknown branch counts", () => {
	const [file] = readCoverage("lcov", native.replace("DA:1,1", "DA:1,3,abc==").replace("1,0,0\nBRF", "1,0,-\nBRF"));
	expect(file?.lines.get(1)).toBe(3);
	expect(file?.branches?.get("20,1,0")).toBeNull();
	expect(file?.functions?.get("6,,productVersion")).toBe(0);
	for (const report of [
		native + native,
		native.replace("BRH:1", "BRH:2"),
		native.replace("FNH:0", "FNH:1"),
		native.replace("FNDA:0", "FNDA:-1"),
		native.replace("DA:1,1", "DA:1,9007199254740992"),
		native.replace("DA:2,0", "DA:1,0"),
		native.replace("FN:6", "FN:0"),
		native.slice(0, -4),
	])
		expect(() => readCoverage("lcov", report)).toThrow();
});
const xml =
	'<coverage lines-valid="2" lines-covered="1"><sources><source>/root</source></sources><packages><package name="p"><classes><class filename="a.py"><methods/><lines><line number="1" hits="3"/><line number="2" hits="0"/></lines></class></classes></package></packages></coverage>';
it("validates Cobertura totals and rejects ambiguous, unsafe or unsupported reports", () => {
	const [file] = readCoverage("cobertura", xml);
	expect(file?.path).toBe("/root/a.py");
	expect(file?.lines.get(1)).toBe(3);
	for (const report of [
		xml.slice(0, -5),
		xml.replace('number="2"', 'number="1"'),
		xml.replace('hits="3"', 'hits="0"'),
		xml.replace('hits="0"', 'hits="0" branch="true"'),
		xml.replace("</sources>", "<source>/two</source></sources>"),
		'<!DOCTYPE doc SYSTEM "file:///private">' + xml,
	])
		expect(() => readCoverage("cobertura", report)).toThrow();
});
const campaign: Campaign = {
	revision: "a".repeat(40),
	repository: "r",
	owner: "o",
	campaign: "build",
	expected: ["one", "two"],
};
function part(scope: string, raw: string) {
	const origin: Origin = {
		...campaign,
		provider: "native",
		platform: "host",
		version: "1",
		format: "lcov",
		packageRoot: ".",
		scope,
		digest: (scope === "one" ? "a" : "b").repeat(64),
	};
	return {
		origin,
		files: readCoverage("lcov", raw).map((file) => ({ ...file, path: "src/entry.js", content: "a".repeat(64) })),
	};
}
const inventory = productionFiles(["src/entry.js", "src/pending.js", "src/native.rs"], ["javascript"]);
const one = part("one", native);
const two = part("two", native.replace("DA:2,0", "DA:2,8").replace("LH:1", "LH:2"));
it("inherits all gate layers, keeps stricter protections and evaluates exact native denominators", () => {
	const report = aggregateCoverage(campaign, inventory, [one, two]);
	const current = {
		id: "observation",
		report,
		trust: "verified-run",
		dirty: false,
		excluded: [],
		configuration: "a",
		policy: "1",
	};
	const project = { id: "floor", kind: "measurement", threshold: 50.00001 } as const;
	const config = {
		coverageGates: {
			project: [project],
			repository: [{ ...project, threshold: 50 }],
			modules: { project: [{ id: "branches", kind: "coverage", metric: "branches", threshold: 50 }] },
		},
		profiles: {
			checks: {
				checks: [{ id: "tests", capabilities: ["coverage"] }],
				gates: [{ id: "absent", kind: "coverage", metric: "statements", threshold: 0, severity: "info" }],
			},
		},
	};
	const policy = readPolicy(config);
	const gates = effectiveGates(policy, "checks");
	expect(gates.map((g) => g.origin)).toEqual(["project", "repository", "module/project", "profile/checks"]);
	expect(() => readPolicy({ coverageGates: { project: [project, project] } })).toThrow();
	for (const g of [
		{ ...project, threshold: 101 },
		{ ...project, kind: "wrong" },
		{ ...project, severity: "optional" },
		{ id: "outside", kind: "source", target: "../x" },
	]) {
		expect(() => readPolicy({ coverageGates: { repository: [g] } })).toThrow();
	}
	const input = { current, gates, rules: {}, verified: true };
	const result = assessCoverage(input);
	expect(result.verdict).toBe("blocked");
	expect(result.conditions.map((c) => [c.state, c.denominator])).toEqual([
		["failed", 2],
		["passed", 2],
		["passed", 2],
		["unavailable", null],
	]);
	expect(assessCoverage({ ...input, gates: gates.slice(1) }).verdict).toBe("passed");
	for (const change of [
		{ verified: false },
		{ current: { ...current, trust: "imported" } },
		{ current: { ...current, report: aggregateCoverage(campaign, inventory, [one]) } },
	]) {
		expect(assessCoverage({ ...input, ...change }).conditions.every((c) => c.state === "unavailable")).toBe(true);
	}
});
it("refuses self-baselines and incomplete comparisons, and keeps a changed gap distinct from lost coverage", () => {
	const current = {
		id: "second",
		report: aggregateCoverage(campaign, inventory, [one, part("two", native)]),
		trust: "verified-run",
		dirty: false,
		excluded: [],
		configuration: "a",
		policy: "1",
	};
	const prior = { ...current, id: "first", report: aggregateCoverage(campaign, inventory, [one, two]) };
	const gates = effectiveGates({
		coverageGates: {
			project: [
				{ id: "losses", kind: "losses", threshold: 0 },
				{ id: "patch", kind: "patch", threshold: 100 },
			],
		},
	});
	const diff = { base: campaign.revision, candidate: campaign.revision, changes: new Map() };
	const input = { current, gates, rules: {}, verified: true };
	expect(assessCoverage(input).conditions.map((c) => c.state)).toEqual(["unavailable", "unavailable"]);
	expect(assessCoverage({ ...input, prior: current, diff }).conditions.every((c) => c.state === "incomparable")).toBe(
		true,
	);
	expect(assessCoverage({ ...input, prior: { ...prior, policy: "other" }, diff }).verdict).toBe("blocked");
	const result = assessCoverage({ ...input, prior, diff });
	expect(result.conditions[0]).toMatchObject({ state: "failed", observed: 1, denominator: 2 });
	expect(result.conditions[1]?.state).toBe("not-applicable");
	diff.changes.set("src/entry.js", {
		type: "M",
		from: "src/entry.js",
		path: "src/entry.js",
		hunks: [{ old: 2, removed: 1, start: 2, count: 1 }],
	});
	const patch = assessCoverage({ ...input, diff });
	expect(patch.conditions[1]).toMatchObject({ state: "failed", observed: 0, denominator: 1 });
});
it("renders the same native decisions offline with no executable labels or private paths", () => {
	const report = aggregateCoverage(campaign, inventory, [one, two]);
	const current = {
		id: "example",
		report,
		trust: "verified-run",
		dirty: false,
		excluded: [],
		configuration: "a",
		policy: "1",
		limitations: [
			"<img src=x onerror=alert(1)>",
			"::error::",
			"/private/foo",
			"token=secret",
			"[link](javascript:alert(1))",
		],
	};
	const r = assessCoverage({
		current,
		gates: [],
		rules: { minCoverage: 100, maxSkipped: 0 },
		verified: true,
		policy: "minimum",
	});
	expect(r.verdict).toBe("passed");
	expect(renderCoverage(r, "lcov", report.lcov)).toBe(report.lcov as string);
	for (const format of ["html", "markdown", "json"]) {
		const text = renderCoverage(r, format);
		expect(text).toContain(r.id);
		expect(text).toContain("minCoverage");
		expect(text).not.toMatch(/::error|private\/foo|token=secret/);
		if (format !== "json") expect(text).not.toMatch(/<img|<script/);
	}
	expect(renderCoverage(r, "markdown")).not.toContain("[link](");
	expect(() => renderCoverage({ ...r, verified: false }, "lcov", report.lcov)).toThrow();
});
it("merges compatible units once and retains separate measurement counts", () => {
	const r = aggregateCoverage(campaign, inventory, [one, two]);
	expect(r).toMatchObject({
		status: "complete",
		eligible: 2,
		measured: 1,
		totals: { covered: 2, lines: 2, unsupported: 1, unmeasured: 1 },
	});
	expect(r.units[0]).toMatchObject({
		lines: [
			[1, 1],
			[2, 8],
		],
		branchTotals: { found: 2, hit: 1 },
		functionTotals: { found: 1, hit: 0 },
	});
	expect(aggregateCoverage(campaign, inventory, [one]).status).toBe("partial");
	for (const change of [
		{ owner: "other" },
		{ campaign: "another" },
		{ revision: "b".repeat(40) },
		{ repository: "other" },
		{ digest: one.origin.digest },
	])
		expect(() =>
			aggregateCoverage(campaign, inventory, [one, { ...two, origin: { ...two.origin, ...change } }]),
		).toThrow();
	for (const other of [
		part("two", native.replace("DA:2", "DA:3")),
		part("two", native.replace("20,1", "21,1")),
		{ ...two, origin: { ...two.origin, platform: "elsewhere" } },
	]) {
		const result = aggregateCoverage(campaign, inventory, [one, other]);
		expect(result.incompatible).toEqual(["src/entry.js"]);
		expect(result.lcov).toBeUndefined();
	}
});

it("resolves exact producer roots and nested package inventory without suffix or Unicode folding", () => {
	const resolve = pathResolver("c:\\build", [
		{ from: "C:/build/pkg", to: "lib" },
		{ from: "//server/share", to: "." },
		{ from: "/mnt/workspace", to: "src" },
	]);
	expect(resolve("C:\\build/pkg\\entry.ts").path).toBe("lib/entry.ts");
	expect(resolve("C:/build/pkg-two/entry.ts").path).toBe("pkg-two/entry.ts");
	expect(resolve("\\\\server\\share\\a.ts").path).toBe("a.ts");
	expect(resolve("/mnt/workspace/é.ts").path).not.toBe(resolve("/mnt/workspace/e\u0301.ts").path);
	for (const path of [
		"C:/build/../x",
		"C:relative",
		"/other/pkg/entry.ts",
		"//server/share-old/a.ts",
		"C:/build/.git/config",
		"https://other/entry.ts",
		"C:/build/x:stream",
		"C:/BUILD/pkg/entry.ts",
	])
		expect(() => resolve(path)).toThrow();
	expect(() => pathResolver("C:/build", [{ from: "c:/build/", to: "other" }])).toThrow();
	const inv = sourceInventory(
		[
			"Makefile",
			"pkg/package.json",
			"pkg/n/Cargo.toml",
			"pkg/n/source.rs",
			"vendor/x.go",
			"tests/a.py",
			"generated/x.js",
			"a.xyz",
			"src/special",
		],
		["rust"],
		{ languages: { "src/special": "rust" } },
	);
	expect(inv.language.get("Makefile")).toBe("make");
	expect(inv.language.get("src/special")).toBe("rust");
	expect(packageOf("pkg/n/source.rs", inv.roots)).toBe("pkg/n");
	expect(packageOf("pkg/name/a", inv.roots)).toBe("pkg");
	expect(inv.excluded.map((e) => e.classification)).toEqual(
		expect.arrayContaining(["unknown", "vendor", "generated", "test"]),
	);
});

it("unions equivalent cross-platform and cross-format units independently of order and exact replay", () => {
	const a = part("one", "SF:x\nDA:1,0\nDA:2,1\nLF:2\nLH:1\nend_of_record\n");
	const b = {
		origin: {
			...two.origin,
			provider: "other",
			format: "cobertura" as const,
			platform: "mac-arm64",
			packageRoot: "src",
			instrumentation: { lines: "direct-v1" },
		},
		files: readCoverage(
			"cobertura",
			'<coverage lines-valid="2" lines-covered="1"><packages><package name="p"><classes><class filename="entry.js"><lines><line number="1" hits="2"/><line number="2" hits="0"/></lines></class></classes></package></packages></coverage>',
		).map((f) => ({ ...f, path: "src/entry.js", content: "a".repeat(64) })),
	};
	const c = { ...a, origin: { ...a.origin, instrumentation: { lines: "direct-v1" } } };
	const result = aggregateCoverage(campaign, inventory, [c, b]);
	expect(result).toEqual(aggregateCoverage(campaign, [...inventory].reverse(), [b, c, b]));
	expect(result).toMatchObject({
		status: "complete",
		totals: { lines: 2, covered: 2 },
		metrics: { packages: { src: { lines: { found: 2, hit: 2 } } }, providers: { other: { lines: { hit: 1 } } } },
	});
	expect(aggregateCoverage(campaign, inventory, [a, b]).status).not.toBe("complete");
	expect(aggregateCoverage(campaign, inventory, [a, a]).missing).toEqual(["two"]);
	expect(() =>
		aggregateCoverage(campaign, inventory, [
			a,
			{ ...b, files: b.files.map((f) => ({ ...f, content: "b".repeat(64) })) },
		]),
	).toThrow("Source changed");
	const conflict = aggregateCoverage(campaign, inventory, [one, part("two", native.replace("20,1", "21,1"))]);
	expect(conflict.status).toBe("partial");
	expect(conflict.conflicts[0]).toMatchObject({ metric: "branches", scopes: ["one", "two"] });
	expect(conflict.totals.lines).toBe(2);
	expect(conflict.functions?.found).toBe(1);
	expect(conflict.branches).toBeUndefined();
	expect(conflict.lcov).toBeUndefined();
});
it("keeps a missing dimension separate from explicit zero or summary-only denominators", () => {
	const a = part("one", "SF:x\nDA:1,1\nLF:1\nLH:1\nBRF:0\nBRH:0\nend_of_record\n");
	const b = part("two", "SF:x\nLF:7\nLH:0\nend_of_record\n");
	const c = part("two", "SF:x\nDA:1,0\nLF:1\nLH:0\nBRDA:1,0,1,1\nBRF:1\nBRH:1\nend_of_record\n");
	for (const report of [b, c]) {
		const r = aggregateCoverage(campaign, inventory, [a, report]);
		expect(r.status).not.toBe("complete");
		expect(r.lcov).toBeUndefined();
		expect(r.completeness.execution).toBeTrue();
	}
	const mixed = aggregateCoverage(campaign, inventory, [a, { ...c, origin: { ...c.origin, provider: "other" } }]);
	expect(mixed.metrics.providers.other?.lines?.found).toBe(1);
});
it("unions weighted native blocks and preserves per-pass counters without inventing lines", () => {
	const passes = [one, two].map(({ origin }, i) => ({
		origin: { ...origin, format: "go" as const },
		files: readCoverage("go", "mode: count\nx:1.1,1.4 2 " + i + "\nx:2.1,2.5 1 " + (1 - i)).map((f) => ({
			...f,
			path: "src/entry.js",
			content: "f".repeat(64),
		})),
	}));
	const result = aggregateCoverage(campaign, inventory, passes);
	expect(result.metrics.repository).toMatchObject({ statements: { found: 3, hit: 3 }, blocks: { found: 2, hit: 2 } });
	expect(result.units[0]?.observations?.map((o) => o.totals?.statements?.hit)).toEqual([1, 2]);
	expect(result.completeness.nativeUnmeasured).toBe(1);
	expect(result.totals.lines).toBe(0);
});
it("rejects missing, stale, ambiguous or oversized v3 mappings and invalid coordinates", () => {
	const file = { path: "bundle", lines: new Map([[1, 1]]) };
	const originals = new Map([
		["a.ts", "aa"],
		["b.ts", "bb"],
	]);
	const run = (mappings: string, segments = 8) =>
		mapLines(
			file,
			"bundle",
			"xx",
			JSON.stringify({ version: 3, file: "bundle", sources: [...originals.keys()], names: [], mappings }),
			originals,
			{ segments },
		);
	expect(run("AAAA,CAAC")[0]?.lines.get(1)).toBe(true);
	for (const m of ["A", "AAAA,CCAA", "AAAA,AAAA", "CAAA", "!", "AAAG", "AACA", "AAAA;AAAA", "AAAA,C", ""])
		expect(() => run(m)).toThrow();
	expect(() => run("AAAA,CAAC", 1)).toThrow("limit");
});

it("gates missing sources, stale patches and incomplete measurement independently of measured lines", () => {
	const rules = {
		minCoverage: 50,
		maxUnmeasured: 0,
		minMeasurement: 70,
		requiredSources: ["entry.js"],
		requiredScopes: ["core"],
		moduleCoverage: { lib: 50 },
		completeReports: true,
		minPatchCoverage: 60,
	};
	validateProfiles({ policies: { checks: rules } });
	expect(() => validateProfiles({ policies: { checks: { minMeasurement: 101 } } })).toThrow();
	const step = { id: "one", coverage: true, capabilities: ["test"] as ["test"] };
	const observation = {
		status: "passed",
		verified: true,
		summary: { passed: 2, failed: 0 },
		lines: 2,
		covered: 1,
		reference: "key",
		coverage: {
			schemaVersion: 1 as const,
			complete: true,
			basis: "hash",
			eligible: 2,
			unmeasured: 0,
			unsupported: 1,
			zeroHit: 0,
			scopes: ["core"],
			sources: [sourceKey("entry.js")],
			modules: { lib: { lines: 2, covered: 1, eligible: 1, measured: 1, unmeasured: 0, unsupported: 0, zeroHit: 0 } },
			patch: { base: "base", candidate: "head", added: 1, removed: 1, unresolved: 0, lines: 1, covered: 1 },
		},
	};
	const baseline = { ...observation, coverageRevision: "base" };
	expect(evaluate(step, observation, rules, baseline).passed).toBe(true);
	expect(evaluate(step, observation, rules).passed).toBe(false);
	expect(evaluate(step, observation, { ...rules, informational: ["minPatchCoverage"] }).passed).toBe(true);
	for (const change of [{ scopes: [] }, { sources: [] }, { complete: false }, { modules: {} }, { unmeasured: 1 }])
		expect(
			evaluate(step, { ...observation, coverage: { ...observation.coverage, ...change } }, rules, baseline).passed,
		).toBe(false);
});

it("never promotes a reported but empty execution or nonexistent locations", () => {
	const empty = part("two", "SF:other.js\nLF:0\nLH:0\nend_of_record\n");
	empty.files = empty.files.map((f) => ({ ...f, path: "src/pending.js" }));
	expect(aggregateCoverage(campaign, inventory, [one, empty])).toMatchObject({ status: "partial", missing: ["two"] });
	expect(() => coverageReport("SF:package.json\nDA:99999,1\nLF:1\nLH:1\nend_of_record\n")).toThrow();
	expect(() => readCoverage("lcov", " ".repeat(64 * 1024 * 1024 + 1))).toThrow(/oversized/);
});

it("canonicalizes the temporary base before creation, without accepting aliases inside reports", async () => {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "quality-base-")));
	try {
		const alias = join(dir, "alias");
		const target = await mkdtemp(join(dir, "base-"));
		await symlink(target, alias, process.platform === "win32" ? "junction" : "dir");
		const folder = await createReportFolder(alias);
		expect(folder).toBe(await realpath(folder));
		const file = join(folder, "測試-đ.xml");
		await expect(artifact(file)).rejects.toThrow("(missing)");
		await writeFile(file, "đ\r\n");
		expect(await artifact(file)).toBe("đ\r\n");
		await expect(artifact(file.replace(target, alias))).rejects.toThrow("(noncanonical)");
		await expect(artifact(file, 3)).rejects.toThrow("(file-limit)");
		await expect(artifact(file, 8, { remaining: 3 })).rejects.toThrow("(combined-limit)");
		await expect(artifact(file, 8, undefined, AbortSignal.abort())).rejects.toThrow("(cancelled)");
		const budget = { remaining: 3, exceeded: false };
		await expect(artifact(file, 3, budget)).rejects.toThrow("(combined-limit)");
		expect(budget.exceeded).toBe(true);
		await expect(createReportFolder(join(dir, "private-missing"))).rejects.toThrow(
			/^Artifact create-directory failed \(missing\)\.$/,
		);
		await writeFile(file, Buffer.from([0xff, 0xfe]));
		await expect(artifact(file)).rejects.toThrow("(unsupported-encoding)");
		await link(file, join(folder, "duplicate"));
		await expect(artifact(file)).rejects.toThrow("(hard-link)");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
it("detects same-size replacement before accepting the report digest", async () => {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "quality-swap-")));
	try {
		const file = join(dir, "lcov.info");
		await writeFile(file, native);
		const chunks = artifactChunks(file, 1024);
		expect((await chunks.next()).done).toBe(false);
		try {
			await rename(file, join(dir, "old"));
			await writeFile(file, native);
			await expect(chunks.next()).rejects.toThrow("(changed)");
		} finally {
			await chunks.return(undefined);
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
