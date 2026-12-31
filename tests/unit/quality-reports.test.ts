import { expect, it } from "bun:test";
import { coverageReport, normalize } from "../../src/features/code-quality/domain/reports.ts";

it("rejects malformed, truncated and inconsistent reports", () => {
	const raw = { exitCode: 0, stdout: "", stderr: "" };
	for (const stdout of [
		"{",
		"{}",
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
		stderr: "(fail) logged\n 1 pass\n 1 skip\n 2 todo\n 0 fail\n",
		exitCode: 0,
	});
	expect(report).toEqual({ findings: [], summary: { passed: 1, skipped: 1, todo: 2, failed: 0 } });
});
