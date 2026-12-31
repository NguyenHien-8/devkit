const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

test("the full check rejects committed, modified and new TS and TSX violations", (t) => {
	const cwd = mkdtempSync(path.join(tmpdir(), "devkit-biome-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	const root = path.resolve(__dirname, "../../..");
	const git = (...args) => execFileSync("git", args, { cwd });
	const write = (file, value) => writeFileSync(path.join(cwd, file), value);
	git("init", "-q");
	copyFileSync(path.join(root, "biome.json"), path.join(cwd, "biome.json"));
	const { scripts } = require("../../../package.json");
	write("package.json", JSON.stringify({ scripts: { check: scripts.check } }, null, 2) + "\n");
	for (const dir of ["src", "tests", "shared", "scripts"]) mkdirSync(path.join(cwd, dir));
	const files = [
		"src/Old.tsx",
		"tests/new case.tsx",
		"src/task.ts",
		"tests/task.test.ts",
		"shared/data.ts",
		"scripts/tool.ts",
	];
	const valid = "export const value = 1;\n";
	for (const file of files) write(file, valid);
	const invalid = "export const value=1";
	write(files[0], invalid);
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
	function check(...errors) {
		const result = spawnSync("bun", ["run", "check"], {
			cwd,
			encoding: "utf8",
			env: { ...process.env, PATH: path.join(root, "node_modules/.bin") + path.delimiter + process.env.PATH },
		});
		const output = result.stdout + result.stderr;
		assert.equal(result.status, errors.length ? 1 : 0, output);
		for (const file of errors) assert.ok(output.replaceAll("\\", "/").includes(file), output);
	}
	check(files[0]);
	for (const file of files) write(file, invalid);
	write("tests/added.tsx", invalid);
	check(...files, "tests/added.tsx");
	git("add", "tests");
	check(...files, "tests/added.tsx");
	for (const file of [...files, "tests/added.tsx"]) write(file, valid);
	check();
});
