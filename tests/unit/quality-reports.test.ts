import { expect, it } from "bun:test";
import policy from "../../devkit/quality.json";
import {
	compatibleLines,
	coverageReport,
	mergeLines,
	outsideCheckout,
	unionLines,
} from "../../src/features/code-quality/domain/coverage.ts";
import { coverageInventory, productionFiles } from "../../src/features/code-quality/domain/inventory.ts";
import { validateJUnit } from "../../src/features/code-quality/domain/junit.ts";
import { normalize } from "../../src/features/code-quality/domain/reports.ts";
import {
	biomeReport,
	testDiagnostics,
	typeDiagnostics,
} from "../../src/features/code-quality/providers/diagnostics.ts";

it("rejects malformed, truncated and inconsistent reports", () => {
	const raw = { exitCode: 0, stdout: "", stderr: "" };
	for (const stdout of [
		"{",
		"{}",
		JSON.stringify({
			summary: { errors: 0, warnings: 0, infos: 5, unchanged: 1, diagnosticsNotPrinted: 0 },
			diagnostics: [],
		}),
		JSON.stringify({ summary: { errors: 1, warnings: 0, unchanged: 1, diagnosticsNotPrinted: 0 }, diagnostics: [] }),
	]) {
		expect(() => normalize(biomeReport, { ...raw, stdout })).toThrow();
	}
	expect(() => normalize(testDiagnostics, raw)).toThrow();
	const valid = "TN:\nSF:src/sample.ts\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
	for (const report of [
		"",
		valid + valid,
		valid.replace("LF:1", "LF:1\nLF:200"),
		valid.replace("LH:1", "LH:0"),
		valid.replace("end_of_record", ""),
		valid.replace("DA:1,1", "DA:1,1\nDA:1,1"),
	]) {
		expect(() => coverageReport(report)).toThrow();
	}
});

it("retains locations, rules and messages for failing native checks", () => {
	const diagnostic = {
		severity: "error",
		message: "invalid",
		category: "format",
		location: { path: "src/a.tsx", start: { line: 2, column: 7 } },
	};
	const stdout = JSON.stringify({
		summary: { errors: 1, warnings: 0, unchanged: 1, diagnosticsNotPrinted: 0 },
		diagnostics: [diagnostic],
	});
	expect(normalize(biomeReport, { stdout, stderr: "", exitCode: 1 }).findings).toEqual([
		{ severity: "error", message: "invalid", rule: "format", path: "src/a.tsx", line: 2, column: 7 },
	]);
	expect(
		normalize(typeDiagnostics, { stdout: "", stderr: "src/a.tsx(3,4): error TS2322: invalid", exitCode: 1 }).findings,
	).toEqual([{ severity: "error", rule: "TS2322", message: "invalid", path: "src/a.tsx", line: 3, column: 4 }]);
});

it("keeps test output separate from Bun totals and failures", () => {
	const report = normalize(testDiagnostics, {
		stdout: "(fail) sample\n",
		stderr: "(fail) logged\n 1 pass\n 1 skip\n 2 todo\n 0 fail\nRan 4 tests across 1 file. [1s]\n",
		exitCode: 0,
	});
	expect(report).toEqual({ findings: [], summary: { passed: 1, skipped: 1, todo: 2, failed: 0 }, fileCount: 1 });
});

it("rejects invalid diagnostic paths, ranges and positions", () => {
	for (const location of [
		{ path: 12 },
		{ path: "a", start: { line: -1, column: 1 } },
		{ path: "a", start: { line: 1, column: "x" } },
		{ path: "a", start: { line: 2, column: 2 }, end: { line: 2, column: 1 } },
	]) {
		const stdout = JSON.stringify({
			summary: { errors: 0, warnings: 0, unchanged: 1, diagnosticsNotPrinted: 0 },
			diagnostics: [{ message: "invalid", severity: "info", location }],
		});
		expect(() => normalize(biomeReport, { stdout, stderr: "", exitCode: 0 })).toThrow();
	}
	expect(() =>
		normalize(testDiagnostics, {
			stdout: "",
			exitCode: 0,
			stderr: " 1 pass\n 0 fail\nRan 3 tests across 1 file. [1s]",
		}),
	).toThrow();
});
it("distinguishes outside coverage, rejects aliases and incompatible totals", () => {
	const record = (path: string) => "TN:\nSF:" + path + "\nFNF:2\nFNH:1\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
	const row = record("package.json");
	expect(() => coverageReport(row + record("./src/../package.json"))).toThrow();
	expect(() => coverageReport(row.replace("FNH:1", "FNH:3"))).toThrow();
	expect(() => coverageReport(row.replace("DA:1", "DA:0"))).toThrow();
	const outside = record("../other.ts");
	expect(outsideCheckout(process.cwd(), "src/..")).toBe(false);
	expect(outsideCheckout(process.cwd(), "../other.ts")).toBe(true);
	expect(coverageReport(outside)).toEqual({ lcov: outside, excluded: ["../other.ts"], files: [] });
	const first = new Map([
		[
			"a",
			new Map([
				[1, false],
				[2, true],
			]),
		],
	]);
	const second = new Map([
		[
			"a",
			new Map([
				[2, true],
				[1, true],
			]),
		],
	]);
	expect(mergeLines([first, second])).toEqual([{ path: "a", lines: 2, covered: 2 }]);
	second.get("a")?.delete(1);
	expect(mergeLines([first, second])).toBeUndefined();
	const stable = new Map([["b", new Map([[1, false]])]]);
	const partial = compatibleLines([first, second, first, stable]);
	expect(partial.incompatible).toEqual(["a"]);
	expect(partial.merged).toEqual(stable);
	expect(compatibleLines([stable, new Map([["b", new Map([[2, true]])]])]).merged.size).toBe(0);
});

it("preserves unmeasured files and canonicalizes measured lines without inventing hits", () => {
	const paths = [
		"src/z.ts",
		"shared/a.ts",
		"src/empty.ts",
		"src/ui.tsx",
		"scripts/tool.mjs",
		"engines/groma/src/main.ts",
		"engines/groma/plugins/scanners/go/worker/main.go",
		"engines/groma/plugins/scanners/x/src/index.ts",
		"src/types.d.ts",
		"node_modules/a/x.js",
		"tests/mock.ts",
		"scripts/ci/tests/tool.test.cjs",
		"engines/groma/test/fixtures/a.ts",
		"dist/output.js",
		"engines/groma/plugins/scanners/x/dist/run.js",
	];
	const hits = new Map([
		[
			"src/z.ts",
			new Map([
				[7, false],
				[2, true],
			]),
		],
		["shared/a.ts", new Map([[4, false]])],
		["src/empty.ts", new Map<number, boolean>()],
		["tests/mock.ts", new Map([[1, true]])],
	]);
	const supported = ["javascript", "typescript"];
	const result = coverageInventory(productionFiles(paths, supported, policy), hits);
	expect(result).toEqual(
		coverageInventory(productionFiles([...paths].reverse(), supported, policy), new Map([...hits].reverse())),
	);
	expect(result.sources).toHaveLength(8);
	expect(result.sources).toContainEqual({
		path: "shared/a.ts",
		module: "core",
		status: "uncovered",
		lines: 1,
		covered: 0,
	});
	expect(result.sources).toContainEqual({ path: "src/ui.tsx", module: "core", status: "unmeasured" });
	expect(result.sources).toContainEqual({ path: "src/empty.ts", module: "core", status: "unmeasured" });
	expect(result.sources).toContainEqual({
		path: "engines/groma/plugins/scanners/go/worker/main.go",
		module: "scanners",
		status: "unsupported",
	});
	expect(result.totals).toEqual({ measured: 1, uncovered: 1, unmeasured: 5, unsupported: 1, lines: 3, covered: 1 });
	expect(result.lcov).toBe(
		"TN:\nSF:shared/a.ts\nDA:4,0\nLF:1\nLH:0\nend_of_record\nTN:\nSF:src/z.ts\nDA:2,1\nDA:7,0\nLF:2\nLH:1\nend_of_record\n",
	);
	expect(unionLines([hits, new Map([["src/z.ts", new Map([[7, true]])]])])).toBeUndefined();
	expect(
		unionLines([
			hits,
			new Map([
				[
					"src/z.ts",
					new Map([
						[7, true],
						[2, false],
					]),
				],
			]),
		])
			?.get("src/z.ts")
			?.get(7),
	).toBe(true);
});

it("counts a failure once when Bun repeats the case in the final recap", () => {
	const stderr = "(fail) case\n1 tests failed:\n(fail) case\n 0 pass\n 1 fail\nRan 1 test across 1 file. [1s]";
	const raw = { stdout: "", stderr, exitCode: 1 };
	expect(normalize(testDiagnostics, raw).findings).toEqual([{ severity: "error", message: "case" }]);
	expect(() => normalize(testDiagnostics, { ...raw, incomplete: true })).toThrow();
});

it("rejects missing Bun totals and all-skipped success", () => {
	for (const stderr of ["1 pass\n0 fail\n", "0 pass\n2 skip\n0 fail\nRan 2 tests across 1 file. [3ms]"])
		expect(() => normalize(testDiagnostics, { stdout: "", stderr, exitCode: 0 })).toThrow();
});

it("binds Bun JUnit to the selected files, testcase outcomes and terminal totals", () => {
	const stderr = " 1 pass\n 1 skip\n 0 fail\nRan 2 tests across 1 file. [1s]\n";
	const counts = 'tests="2" failures="0" skipped="1"';
	const junit = `<testsuites ${counts}><testsuite file="case.test.ts" ${counts}>
 <testcase file="case.test.ts" name="ok"/><testcase file="case.test.ts" name="platform"><skipped/></testcase>
 </testsuite></testsuites>`;
	const report = (xml: string, files = ["./case.test.ts"]) => {
		const { summary, fileCount } = normalize(testDiagnostics, {
			stdout: "",
			stderr: stderr.replace("1 file.", files.length + " file."),
			exitCode: 0,
		});
		validateJUnit(xml, process.cwd(), files, summary, fileCount ?? 0);
		return { summary };
	};
	const emptyFile = '<testsuite file="empty.test.ts" tests="0" failures="0" skipped="0"/>';
	expect(() =>
		report(junit.replace("</testsuites>", emptyFile + "</testsuites>"), ["case.test.ts", "empty.test.ts"]),
	).toThrow();
	expect(report(junit).summary).toEqual({ passed: 1, skipped: 1, todo: 0, failed: 0 });
	for (const malformed of [
		"",
		junit.slice(0, -3),
		junit.replaceAll("case.test.ts", "wrong.test.ts"),
		junit.replace("<skipped/>", "<failure/>"),
		junit.replace("<skipped/>", "<skipped/><skipped/>"),
		junit.replace('tests="2"', 'tests="1"'),
		"<!DOCTYPE test>" + junit,
	]) {
		expect(() => report(malformed)).toThrow();
	}
});

it("accepts native GitHub Actions metadata only at the file suite boundary", async () => {
	// One file suite from CI run 52966206639, with the root counters reduced to match.
	const xml = await Bun.file(new URL("../fixtures/bun-github-actions.xml", import.meta.url)).text();
	const file = "engines/groma/plugins/tests/scanner-upgrades.test.ts";
	const parse = (junit: string) =>
		validateJUnit(junit, process.cwd(), [file], { passed: 1, failed: 0, skipped: 0, todo: 0 }, 1);
	expect(() => parse(xml)).not.toThrow();
	const block = xml.match(/<properties>[\s\S]*?<\/properties>/)?.[0] ?? "";
	expect(block).toContain('name="commit"');
	for (const invalid of [
		xml.replace(block, block + block),
		xml.replace(block, `<testsuite file="${file}" tests="0" failures="0" skipped="0"/>${block}`),
		xml.replace(block, "").replace("<testsuite ", block + "<testsuite "),
		xml.replace(block, "").replace("</testsuite>", block + "</testsuite>"),
		xml.replace('name="commit"', 'name="ci"'),
		xml.replace('name="ci"', 'name="unknown"'),
		xml.replace("value=", "other="),
		xml.replace("<properties>", "<properties><testcase/>"),
		xml.replace("/>", ">payload</property>"),
		xml.replace('failures="0"', 'failures="1"'),
		xml.replaceAll(file, "other.test.ts"),
	])
		expect(() => parse(invalid)).toThrow();
});

it("rejects conflicting GitHub Actions metadata across files", () => {
	const suite = (file: string, commit: string) =>
		`<testsuite file="${file}" tests="1" failures="0" skipped="0"><properties><property name="commit" value="${commit}"/></properties><testcase file="${file}" name="test"/></testsuite>`;
	const check = (commit: string) =>
		validateJUnit(
			`<testsuites tests="2" failures="0" skipped="0">${suite("a.ts", "first")}${suite("b.ts", commit)}</testsuites>`,
			process.cwd(),
			["a.ts", "b.ts"],
			{ passed: 2, failed: 0, skipped: 0, todo: 0 },
			2,
		);
	expect(() => check("first")).not.toThrow();
	expect(() => check("second")).toThrow();
});
