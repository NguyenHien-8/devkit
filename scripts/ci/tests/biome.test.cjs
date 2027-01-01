const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

test("full and staged checks cover authored modules and preserve scanner input fixtures", (t) => {
	const cwd = mkdtempSync(path.join(tmpdir(), "devkit-biome-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	const root = path.resolve(__dirname, "../../..");
	const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
	const write = (file, value) => {
		mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
		writeFileSync(path.join(cwd, file), value);
	};
	git("init", "-q");
	git("config", "core.autocrlf", "false");
	copyFileSync(path.join(root, "biome.json"), path.join(cwd, "biome.json"));
	copyFileSync(path.join(root, "package.json"), path.join(cwd, "package.json"));
	const files = [
		"src/Old.tsx",
		"tests/new case.tsx",
		"src/task.ts",
		"tests/task.test.ts",
		"shared/data.ts",
		"scripts/tool.ts",
		"scripts/tool.cjs",
		"scripts/tests/tool.test.mjs",
		"engines/groma/src/view.tsx",
		"engines/groma/tests/nested/view.test.ts",
		"engines/groma/scripts/tool.js",
		"engines/groma/packages/scanner/src/index.mts",
		"engines/groma/plugins/scanners/c/grammar/grammar.cjs",
		"engines/groma/plugins/scanners/react/src/view.jsx",
		"engines/groma/plugins/tests/sample.test.cts",
	];
	const valid = (file) => (file.startsWith("engines/") ? "const _value = 'ok'\n" : 'const _value = "ok";\n');
	for (const file of files) write(file, valid(file));
	const invalid = "const _value='ok'";
	write(files[0], "const _value=1");
	git("add", ".");
	git(
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.org",
		"-c",
		"commit.gpgsign=false",
		"commit",
		"-qm",
		"fixture",
	);
	const options = {
		cwd,
		encoding: "utf8",
		env: { ...process.env, PATH: path.join(root, "node_modules/.bin") + path.delimiter + process.env.PATH },
	};
	function check(...errors) {
		const result = spawnSync("bun", ["run", "check"], options);
		const output = result.stdout + result.stderr;
		assert.equal(result.status, errors.length ? 1 : 0, output);
		for (const file of errors) assert.ok(output.replaceAll("\\", "/").includes(file), output);
	}
	check(files[0]);
	files.push("tests/added.tsx");
	for (const file of files) write(file, invalid);
	const fixture = "engines/groma/test/fixtures/javascript-invalid/src/broken.js";
	write(fixture, "function (");
	check(...files);
	git("add", ".");
	check(...files);
	execFileSync(process.execPath, [path.join(root, "node_modules/lint-staged/bin/lint-staged.js")], options);
	for (const file of files) assert.equal(git("show", `:${file}`), valid(file), file);
	assert.equal(git("show", `:${fixture}`), "function (");
	check();
	const scanner = "engines/groma/plugins/scanners/example/src/index.ts";
	write(scanner, "export function next(n: number) {\n  n += 1\n  return n\n}\n");
	check(scanner);
});
