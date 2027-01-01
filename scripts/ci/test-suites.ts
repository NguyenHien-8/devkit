import { statSync } from "node:fs";
import type { TestPass } from "./run-ci-tests.ts";

// This portable plugin suite also belongs to standalone scanner qualification.
export const upgradeSuite = "engines/groma/plugins/tests/scanner-upgrades.test.ts";

export function testCommand(pass: TestPass) {
	return {
		files: pass.files.map((file) => (file.startsWith("./") ? file : `./${file}`)),
		env: { ...process.env, DEVKIT_TEST_SKIP_DOM_PRELOAD: pass.env.DEVKIT_TEST_SKIP_DOM_PRELOAD ?? undefined },
	};
}

export function bunSuites(root: string) {
	const pattern = new Bun.Glob(`${root}/**/*{.test,.spec,_test,_spec}.{ts,tsx,js,jsx,mts,mjs,cts,cjs}`);
	const files = [...pattern.scanSync()].map((file) => file.replaceAll("\\", "/")).sort();
	if (!files.length) throw new Error(`No test suites in ${root}`);
	return files;
}

// Bun can exit successfully when only some of the requested files are present.
export function requireSuites(files: readonly string[]) {
	const seen = new Set<string>();
	for (const file of files) {
		const key = file.replace(/^\.\//, "");
		if (seen.has(key)) throw new Error(`Duplicate test suite: ${file}`);
		if (!statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`Missing test suite: ${file}`);
		seen.add(key);
	}
}
