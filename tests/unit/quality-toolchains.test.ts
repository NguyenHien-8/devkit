import { expect, it } from "bun:test";
import type { Output } from "../../src/features/code-quality/domain/reports.ts";
import { builtins } from "../../src/features/code-quality/services/selection.ts";

const out = (stdout: string): Output => ({ stdout, stderr: "", exitCode: 0 });
it("validates Vitest assertion counts independently from Istanbul coverage", () => {
	for (const id of ["vitest-v8", "vitest-istanbul"]) {
		const provider = builtins.find((p) => p.id === id);
		if (!provider) throw Error(id);
		const report = {
			success: true,
			numTotalTests: 1,
			numPassedTests: 1,
			numFailedTests: 0,
			testResults: [{ assertionResults: [{ status: "passed" }] }],
		};
		expect(provider.version(out("vitest/4.1.0 win32"))).toBe("4.1.0");
		expect(() => provider.version(out("vitest/2.0.1"))).toThrow();
		expect(provider.parse(out(JSON.stringify(report))).summary.passed).toBe(1);
		expect(() => provider.parse(out(JSON.stringify({ ...report, numTotalTests: 2 })))).toThrow();
		expect(() => provider.parse(out("{}"))).toThrow();
	}
});
it("requires completed native tests for Python, Rust and compiled TAP before collection", () => {
	for (const [id, version, summary] of [
		["coverage-py", "Python 3.14.1", "Ran 2 tests in 0.10s\n\nOK (skipped=1)"],
		["pytest-cov", "Python 3.11.1", "=== 1 passed in 0.18s ==="],
		[
			"cargo-llvm-cov",
			"cargo-llvm-cov 0.6.15",
			"test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out;",
		],
		["clang", "Apple clang version 17.0.0", "1..1\nok 1 - correct"],
		["gcc", "gcc (GCC) 15.2.1", "ok 1\n1..1"],
	] as const) {
		const p = builtins.find((p) => p.id === id);
		if (!p) throw Error(id);
		expect(p.version(out(version))).toMatch(/^\d+\./);
		expect(() => p.version(out("999.1.0"))).toThrow();
		expect(p.parse(id === "coverage-py" ? { ...out(""), stderr: summary } : out(summary)).summary.passed).toBe(1);
		expect(() => p.parse(out("no tests"))).toThrow();
	}
});
it("checks native Go, JaCoCo and Coverlet runner totals", () => {
	const jvm = "Tests run: 2, Failures: 0, Errors: 0, Skipped: 1";
	for (const [id, version, summary] of [
		[
			"go",
			"go version go1.26.2 linux/amd64",
			["run", "pass", "pass"]
				.map((Action, i) => JSON.stringify({ Action, Package: "p", Test: i === 2 ? undefined : "TestValue" }))
				.join("\n"),
		],
		["dotnet", "10.0.202", "Passed! - Failed: 0, Passed: 1, Skipped: 0, Total: 1"],
		["gradle-jacoco", "Gradle 9.2", jvm],
		["maven-jacoco", "Apache Maven 3.9.1", jvm],
	] as const) {
		const p = builtins.find((p) => p.id === id);
		if (!p) throw Error(id);
		expect(p.version(out(version))).toMatch(/^\d+\./);
		expect(() => p.version(out("999.1.0"))).toThrow();
		expect(p.parse(out(summary)).summary.passed).toBe(1);
		expect(() => p.parse(out("no tests"))).toThrow();
	}
});
it("refuses absent native completion markers for Swift, Dart, Flutter, PHP and Ruby", () => {
	const dart = '{"type":"testDone","result":"success","skipped":false}\n{"type":"done","success":true}';
	for (const [id, version, summary] of [
		["swiftpm", "Swift version 6.1.0", "Executed 1 test, with 0 failures (0 unexpected)"],
		["dart", "Dart SDK version: 3.10.1", dart],
		["flutter", "Dart SDK version: 3.10.1", dart],
		["phpunit", "PHP 8.4.2", "OK (1 test, 4 assertions)"],
		["simplecov", "ruby 3.4.5", "1 runs, 1 assertions, 0 failures, 0 errors, 0 skips"],
	] as const) {
		const p = builtins.find((p) => p.id === id);
		if (!p) throw Error(id);
		expect(p.version(out(version))).toMatch(/^\d+\./);
		expect(() => p.version(out("999.1.0"))).toThrow();
		expect(p.parse(out(summary)).summary.passed).toBe(1);
		expect(() => p.parse(out("no tests"))).toThrow();
	}
});
it("does not treat program output as unittest or TAP success", () => {
	const py = builtins.find((p) => p.id === "coverage-py");
	const clang = builtins.find((p) => p.id === "clang");
	if (!py || !clang) throw Error("Missing provider");
	expect(() => py.parse({ ...out("Ran 1 test in 0.1s\nOK"), stderr: "Ran 0 tests in 0.1s\nOK" })).toThrow();
	expect(() => clang.parse(out("1..1\nok 1\nnot ok"))).toThrow();
});
