const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

test("TSX checks isolate existing debt but reject new, edited and committed violations", (t) => {
	const cwd = mkdtempSync(path.join(tmpdir(), "devkit-tsx-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	const root = path.resolve(__dirname, "../../..");
	const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
	const write = (file, value) => writeFileSync(path.join(cwd, file), value);
	function check(status, count, base = "HEAD", ...args) {
		const result = spawnSync("bun", [path.join(root, "scripts/ci/check-tsx.ts"), ...args], {
			cwd,
			encoding: "utf8",
			env: {
				...process.env,
				DEVKIT_TSX_BASE: base,
				PATH: path.join(root, "node_modules/.bin") + path.delimiter + process.env.PATH,
			},
		});
		assert.equal(result.status, status, result.stderr);
		assert.match(result.stdout, new RegExp(`Biome: ${count} `));
		if (status) assert.match(result.stdout + result.stderr, /format/);
	}
	git("init", "-q");
	copyFileSync(path.join(root, "biome.json"), path.join(cwd, "biome.json"));
	for (const dir of ["src", "tests"]) mkdirSync(path.join(cwd, dir));
	const commit = () =>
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
	write("src/Old.tsx", "export const old=1");
	git("add", ".");
	commit();
	const before = git("rev-parse", "HEAD");
	check(0, 0);
	check(1, 1, before, "--report");
	write("tests/new case.tsx", "export const test=2");
	check(1, 1);
	git("add", "tests");
	check(1, 1);
	commit();
	check(1, 1, before);
	write("src/Old.tsx", "export const old=3");
	check(1, 1);
	write("src/Old.tsx", "export const old = 3;\n");
	check(0, 1);
});
