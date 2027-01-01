import { expect, test } from "bun:test";
import { examples } from "../../engines/groma/plugins/tests/scanner-examples.ts";
import { affected } from "../../scripts/architecture/qualify-scanners.ts";
import { scannerTestPlan } from "../../scripts/architecture/scanner-tests.ts";
import pin from "../../scripts/architecture/upstream.json";

test("scanner qualification limits isolated changes and covers shared host dependencies", () => {
	expect(affected([".github/license/scanners/ada/THIRD-PARTY-NOTICES.txt"])).toEqual(["ada"]);
	expect(affected(["README.md"])).toEqual([]);
	expect(affected(["engines/groma/src/shared/display-name.ts"])).toEqual(["typescript"]);
	expect(affected(["engines/groma/src/shared/repository-path.ts"]).sort()).toEqual(["angular", "react", "rust", "vue"]);
	expect(affected(["scripts/ci/install-scanner-swift.ps1"], "win32-arm64")).toEqual(["swift"]);
	expect(affected(["scripts/ci/install-scanner-swift.ps1"], "darwin-x64")).toEqual([]);
	expect(affected(["engines/groma/plugins/scanners/php/src/index.ts"])).toEqual(["php"]);
	expect(affected(["engines/groma/plugins/scanners/jvm-package.ts"]).sort()).toEqual([
		"cobol",
		"java",
		"kotlin",
		"scala",
	]);
	for (const file of [
		"engines/groma/package.json",
		"engines/groma/src/shared/require-value.ts",
		"engines/groma/packages/scanner/index.ts",
		"engines/groma/plugins/build.ts",
		"scripts/ci/test-suites.ts",
	]) {
		expect(affected([file], "win32-x64")).toEqual(pin.scanners);
	}
});

test("standalone scanner qualification includes every plugin and affected jobs retain native filters", () => {
	const release = scannerTestPlan(pin.scanners, "linux-x64", false);
	const paired = scannerTestPlan(pin.scanners, "linux-x64", true);
	const files = (plan: typeof release) => plan.flatMap((pass) => pass.files);
	const root = "engines/groma/plugins/tests/";
	expect(files(release)).toEqual([...files(paired), `${root}scanner-upgrades.test.ts`].sort());
	expect(release[0]?.args).toContain("--parallel=2");
	for (const id of pin.scanners) {
		const suites = files(scannerTestPlan([id], "linux-x64", true));
		expect(suites.length).toBeGreaterThan(0);
		expect(suites.includes(`${root}scanner-fresh-checkout.test.ts`)).toBe(id !== "r");
	}
	const affected = scannerTestPlan(["vue", "ruby", "go", "rust"], "win32-x64", true);
	const suites = files(affected);
	expect(suites).toContain(`${root}ruby-vue.test.ts`);
	expect(suites).toContain(`${root}execution-evidence.test.ts`);
	expect(new Set(suites).size).toBe(suites.length);
	expect(affected.find((pass) => pass.files.includes(`${root}execution-evidence-native.test.ts`))?.args).toContain(
		"^(Go|Rust) ",
	);
	expect(() => scannerTestPlan(["vue", "vue"], "linux-x64", true)).toThrow();
});

test("every supported release package has a source fixture", () => {
	expect(Object.keys(examples).sort()).toEqual([...pin.scanners].sort());
	for (const host of ["win32-arm64", "win32-x64", "linux-arm64", "linux-x64", "darwin-arm64"]) {
		expect(affected(undefined, host)).toEqual(pin.scanners);
	}
	expect(affected(undefined, "darwin-x64")).toEqual(pin.scanners.filter((id) => id !== "swift"));
});
