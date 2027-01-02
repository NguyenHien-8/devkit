import { expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { scannerMetadata } from "../../engines/groma/plugins/scanners/package-metadata.ts";
import { officialScannerCatalog } from "../../engines/groma/src/features/scanning/runtime/modules/official-catalog.ts";

const root = resolve(import.meta.dir, "../..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

test("OpenTUI pins the project TypeScript peer and round-trips FFI structs", async () => {
	const core = Bun.resolveSync("@opentui/core", resolve(root, "engines/groma"));
	const entry = Bun.resolveSync("bun-ffi-structs", core);
	const ffi = JSON.parse(source(resolve(entry, "../../package.json")));
	const compiler = JSON.parse(source(Bun.resolveSync("typescript/package.json", entry)));
	expect(compiler.version).toBe(JSON.parse(source("package.json")).devDependencies.typescript);
	expect(ffi.peerDependencies.typescript).toBe(compiler.version);
	const { defineStruct } = await import(pathToFileURL(entry).href);
	const point = defineStruct([
		["x", "i32"],
		["y", "i32"],
	]);
	const value = { x: -12, y: 34 };
	expect(point.unpack(point.pack(value))).toEqual(value);
});

// Match local file references while allowing repository URLs and SPDX identifiers.
test("build, export and scanner entrypoints do not use repository or dependency notice files", () => {
	const scannerRoot = "engines/groma/plugins/scanners";
	const paths = new Set([
		"src/app/readme.ts",
		"scripts/architecture/sync-architecture.ts",
		`${scannerRoot}/c/generate-parser.ts`,
		`${scannerRoot}/cpp/generate-parser.ts`,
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
			/\.github\/license|distribution-notices|notice-path|['"`](?:[\w./-]*[/.-])?(?:LICEN[CS]E|COPYING|NOTICE|THIRD[-_]PARTY[-_]NOTICES)(?:[.\-'"`])|DEVKIT_DISTRIBUTION_NOTICES|\blicen[cs]e\b|\bMIT\b|\bAGPL-3\.0\b/i,
		);
	}
});

test("bundled scanner metadata preserves DevKit identifiers without publishing build dependencies", () => {
	for (const path of ["package.json", "engines/groma/package.json"]) {
		expect(JSON.parse(source(path)).license).toBe("AGPL-3.0");
	}
	for (const { id } of officialScannerCatalog) {
		const manifest = JSON.parse(source(`engines/groma/plugins/scanners/${id}/package.json`));
		const metadata = scannerMetadata(manifest);
		expect(metadata).toMatchObject({ name: manifest.name, version: manifest.version, license: "AGPL-3.0" });
		for (const key of [
			"dependencies",
			"devDependencies",
			"optionalDependencies",
			"peerDependencies",
			"scripts",
			"exports",
			"groma",
		]) {
			expect(metadata).not.toHaveProperty(key);
		}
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
		writeFileSync(
			resolve(pkg, "package.json"),
			JSON.stringify({
				name: "example",
				version: "1.0.0",
				homepage: "https://example.org",
				license: "PrivateSentinel",
			}),
		);
		const { creditsControl } = await import(pathToFileURL(resolve(dir, web, "chrome/credits.ts")).href);
		const html = creditsControl("info", "logo");
		expect(html).toContain("example");
		expect(html).toContain("https://example.org");
		expect(html).toContain("1.0.0");
		expect(html).not.toMatch(/PrivateSentinel|Unspecified|\bLICENSE\b|AGPL-3\.0/i);
		const { fontCss } = await import(pathToFileURL(resolve(dir, web, "atoms/fonts/index.ts")).href);
		expect(fontCss).toContain("DejaVu Sans Mono");
		expect(fontCss).toContain("data:font/ttf;base64,");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
