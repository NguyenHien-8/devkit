const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { existsSync, readFileSync } = require("node:fs");
const { relative, resolve, sep } = require("node:path");
const { test } = require("node:test");

const root = resolve(__dirname, "../../..");
const engine = "engines/groma";
const scanners = `${engine}/plugins`;
const typescript = /\.(?:ts|tsx|mts|cts)$/;

function owner(file) {
	if (file.startsWith(`${scanners}/`) || file === `${engine}/scripts/package-csharp-scanner.ts`) return scanners;
	// These suites import Core services with parameter properties, which the engine's erasable syntax forbids.
	if (
		file === `${engine}/tests/integration/native.test.ts` ||
		file === `${engine}/tests/integration/external-history.test.ts`
	)
		return ".";
	return file.startsWith(`${engine}/`) ? engine : ".";
}

test("all type-checking projects install the root TypeScript compiler version", () => {
	const manifest = (file) => JSON.parse(readFileSync(resolve(root, file, "package.json"), "utf8"));
	const version = manifest(".").devDependencies.typescript;
	for (const project of [".", engine, scanners]) {
		assert.equal(manifest(project).devDependencies.typescript, version, project);
		assert.equal(manifest(`${project}/node_modules/typescript`).version, version, project);
	}
});

test("strict TypeScript projects own each authored file exactly once and omit scanner input fixtures", () => {
	const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
		cwd: root,
		encoding: "utf8",
	}).split("\0");
	const missing = new Set(
		files.filter(
			(file) =>
				typescript.test(file) && !file.startsWith(`${engine}/test/fixtures/`) && existsSync(resolve(root, file)),
		),
	);

	for (const project of [".", engine, scanners]) {
		const cwd = resolve(root, project);
		// Inspect resolved project roots only. Following imports would count shared dependencies multiple times.
		const config = execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--showConfig"], {
			cwd,
			encoding: "utf8",
		});
		const { compilerOptions, files: selected } = JSON.parse(config);
		assert.equal(compilerOptions.strict, true, project);
		assert.notEqual(compilerOptions.noCheck, true, project);
		assert.equal(compilerOptions.noEmit, true, project);
		assert.equal(compilerOptions[project === "." ? "noUncheckedIndexedAccess" : "erasableSyntaxOnly"], true, project);
		for (const entry of selected) {
			if (!typescript.test(entry)) continue;
			const file = relative(root, resolve(cwd, entry)).split(sep).join("/");
			assert.equal(owner(file), project, `Wrong TypeScript project for ${file}`);
			assert.ok(missing.delete(file), `Duplicate or unexpected TypeScript input in ${project}: ${file}`);
		}
	}
	assert.deepEqual([...missing].sort(), [], "Files missing from TypeScript projects");
});
