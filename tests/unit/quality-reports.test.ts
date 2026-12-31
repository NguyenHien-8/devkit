import { expect, it } from "bun:test";
import { coverageReport, mergeLines } from "../../src/features/code-quality/domain/coverage.ts";
import { normalize } from "../../src/features/code-quality/domain/reports.ts";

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
		expect(() => normalize("biome", { ...raw, stdout })).toThrow();
	}
	expect(() => normalize("test", raw)).toThrow();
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
	expect(normalize("biome", { stdout, stderr: "", exitCode: 1 }).findings).toEqual([
		{ severity: "error", message: "invalid", rule: "format", path: "src/a.tsx", line: 2, column: 7 },
	]);
	expect(
		normalize("types", { stdout: "", stderr: "src/a.tsx(3,4): error TS2322: invalid", exitCode: 1 }).findings,
	).toEqual([{ severity: "error", rule: "TS2322", message: "invalid", path: "src/a.tsx", line: 3, column: 4 }]);
});

it("keeps test output separate from Bun totals and failures", () => {
	const report = normalize("test", {
		stdout: "(fail) sample\n",
		stderr: "(fail) logged\n 1 pass\n 1 skip\n 2 todo\n 0 fail\nRan 4 tests across 1 file. [1s]\n",
		exitCode: 0,
	});
	expect(report).toEqual({ findings: [], summary: { passed: 1, skipped: 1, todo: 2, failed: 0 } });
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
		expect(() => normalize("biome", { stdout, stderr: "", exitCode: 0 })).toThrow();
	}
	expect(() =>
		normalize("test", { stdout: "", exitCode: 0, stderr: " 1 pass\n 0 fail\nRan 3 tests across 1 file. [1s]" }),
	).toThrow();
});
it("distinguishes outside coverage, rejects aliases and incompatible totals", () => {
	const record = (path: string) => "TN:\nSF:" + path + "\nFNF:2\nFNH:1\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
	const row = record("package.json");
	expect(() => coverageReport(row + record("./src/../package.json"))).toThrow();
	expect(() => coverageReport(row.replace("FNH:1", "FNH:3"))).toThrow();
	expect(() => coverageReport(row.replace("DA:1", "DA:0"))).toThrow();
	const outside = record("../other.ts");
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
});

it("counts a failure once when Bun repeats the case in the final recap", () => {
	const stderr = "(fail) case\n1 tests failed:\n(fail) case\n 0 pass\n 1 fail\nRan 1 test across 1 file. [1s]";
	const raw = { stdout: "", stderr, exitCode: 1 };
	expect(normalize("test", raw).findings).toEqual([{ severity: "error", message: "case" }]);
	expect(() => normalize("test", { ...raw, incomplete: true })).toThrow();
});

it("rejects missing Bun totals and all-skipped success", () => {
	for (const stderr of ["1 pass\n0 fail\n", "0 pass\n2 skip\n0 fail\nRan 2 tests across 1 file. [3ms]"])
		expect(() => normalize("test", { stdout: "", stderr, exitCode: 0 })).toThrow();
});

it("binds Bun JUnit to the selected files, testcase outcomes and terminal totals", () => {
	const stderr = " 1 pass\n 1 skip\n 0 fail\nRan 2 tests across 1 file. [1s]\n";
	const counts = 'tests="2" failures="0" skipped="1"';
	const junit = `<testsuites ${counts}><testsuite file="case.test.ts" ${counts}>
 <testcase file="case.test.ts" name="ok"/><testcase file="case.test.ts" name="platform"><skipped/></testcase>
 </testsuite></testsuites>`;
	const report = (xml: string) =>
		normalize(
			"test",
			{ exitCode: 0, stdout: "", stderr, junit: xml },
			{ root: process.cwd(), files: ["./case.test.ts"] },
		);
	const emptyFile = '<testsuite file="empty.test.ts" tests="0" failures="0" skipped="0"/>';
	expect(() =>
		normalize(
			"test",
			{
				exitCode: 0,
				stdout: "",
				stderr: stderr.replace("1 file.", "2 files."),
				junit: junit.replace("</testsuites>", emptyFile + "</testsuites>"),
			},
			{ root: process.cwd(), files: ["case.test.ts", "empty.test.ts"] },
		),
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
