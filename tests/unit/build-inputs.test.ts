import { expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { officialScannerCatalog } from "../../engines/groma/src/features/scanning/runtime/modules/official-catalog.ts";

const root = resolve(import.meta.dir, "../..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

// Match local file references while allowing repository URLs and SPDX identifiers.
test("build, export and scanner entrypoints do not use repository or dependency notice files", () => {
	const scannerRoot = "engines/groma/plugins/scanners";
	const paths = new Set([
		"scripts/build/build.ts",
		"engines/groma/scripts/build.ts",
		"engines/groma/plugins/build.ts",
		"engines/groma/src/features/visualization/web/atoms/fonts/index.ts",
		"engines/groma/src/features/visualization/web/chrome/credits.ts",
		"src/features/export/services/browser-export.ts",
		...officialScannerCatalog.map(({ id }) =>
			id === "csharp" ? "engines/groma/scripts/package-csharp-scanner.ts" : `${scannerRoot}/${id}/build.ts`,
		),
	]);
	for (const helper of new Bun.Glob("*.ts").scanSync({ cwd: resolve(root, scannerRoot) }))
		paths.add(`${scannerRoot}/${helper}`);
	for (const path of paths) {
		expect(source(path), path).not.toMatch(
			/\.github\/license|distribution-notices|notice-path|['"`](?:[\w./-]*[/.-])?(?:LICEN[CS]E|COPYING|NOTICE|THIRD[-_]PARTY[-_]NOTICES)(?:[.\-'"`])|DEVKIT_DISTRIBUTION_NOTICES/,
		);
	}
});

test("release and Pages use the same inputs as local compilation", () => {
	for (const path of [
		"flake.nix",
		".github/workflows/ci.yml",
		".github/workflows/release.yml",
		".github/workflows/architecture.yml",
	]) {
		expect(source(path), path).not.toMatch(/--distribution|distributionNotices|\.github\/license/);
	}
	expect(JSON.parse(source("package.json")).files).not.toContain(".github/license");
});

test("architecture fonts and credits work with package metadata alone", async () => {
	const dir = mkdtempSync(resolve(tmpdir(), "dk-credits-"));
	try {
		const web = "src/features/visualization/web";
		for (const file of [
			web + "/atoms/fonts",
			web + "/atoms/escape.ts",
			web + "/chrome/credits.ts",
			"src/infrastructure/compiled-asset.ts",
		]) {
			cpSync(resolve(root, "engines/groma", file), resolve(dir, file), { recursive: true });
		}
		const pkg = resolve(dir, "node_modules/example");
		mkdirSync(pkg, { recursive: true });
		writeFileSync(resolve(dir, "package.json"), JSON.stringify({ dependencies: { example: "1.0.0" } }));
		writeFileSync(resolve(pkg, "package.json"), JSON.stringify({ name: "example", version: "1.0.0" }));
		const { creditsControl } = await import(pathToFileURL(resolve(dir, web, "chrome/credits.ts")).href);
		const html = creditsControl("info", "logo");
		expect(html).toContain("example");
		expect(html).toContain("Unspecified");
		const { fontCss } = await import(pathToFileURL(resolve(dir, web, "atoms/fonts/index.ts")).href);
		expect(fontCss).toContain("DejaVu Sans Mono");
		expect(fontCss).toContain("data:font/ttf;base64,");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
