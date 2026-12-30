import { expect, test } from "bun:test";
import { examples } from "../../engines/groma/plugins/tests/scanner-examples.ts";
import { affected } from "../../scripts/architecture/qualify-scanners.ts";
import pin from "../../scripts/architecture/upstream.json";

test("scanner qualification limits isolated changes and covers shared host dependencies", () => {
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
		"engines/groma/packages/scanner/index.ts",
		"engines/groma/plugins/build.ts",
	]) {
		expect(affected([file], "win32-x64")).toEqual(pin.scanners);
	}
});

test("every supported release package has a source fixture", () => {
	expect(Object.keys(examples).sort()).toEqual([...pin.scanners].sort());
	for (const host of ["win32-arm64", "win32-x64", "linux-arm64", "linux-x64", "darwin-arm64"]) {
		expect(affected(undefined, host)).toEqual(pin.scanners);
	}
	expect(affected(undefined, "darwin-x64")).toEqual(pin.scanners.filter((id) => id !== "swift"));
});
