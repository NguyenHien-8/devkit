// Explicit distribution gate only. Normal source and tooling tests need no notice archive.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, join } = require("node:path");
const { test } = require("node:test");
const { distribute, filename, inventory, verifyRelink } = require("../distribution.cjs");
const sha = "a".repeat(40);

test("only a complete, unaltered companion for this revision qualifies", (t) => {
	const out = mkdtempSync(join(tmpdir(), "devkit-notices-"));
	t.after(() => rmSync(out, { recursive: true, force: true }));
	const file = join(out, filename);
	const verify = () => distribute("verify", out, sha);
	assert.throws(verify, /ENOENT/);
	assert.throws(() => distribute("stage", out, "main"), /full DevKit source commit/);
	distribute("stage", out, sha);
	verify();
	const actual = readFileSync(file, "utf8");
	assert.ok(actual.includes(`/archive/${sha}.tar.gz`));
	for (const path of [
		"LICENSE",
		".github/license/LICENSE-Backlog.md",
		".github/license/LICENSE-groma.md",
		".github/license/runtimes/Bun.md",
		".github/license/runtimes/WebKit.txt",
		".github/license/scanners/csharp.txt",
		".github/license/fonts/OFL.txt",
	]) {
		assert.ok(actual.includes(readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim()), path);
	}
	assert.throws(() => distribute("verify", out, "b".repeat(40)), /stale/);
	writeFileSync(file, actual.slice(0, -50));
	assert.throws(verify, /Incomplete/);
	assert.throws(() => distribute("stage", out, sha), /EEXIST/);
});

test("missing upstream texts, changed dependencies and conflicting product licenses fail closed", (t) => {
	const root = process.cwd();
	const temp = mkdtempSync(join(tmpdir(), "devkit-inputs-"));
	t.after(() => {
		process.chdir(root);
		rmSync(temp, { recursive: true, force: true });
	});
	const paths = inventory()
		.trimEnd()
		.split("\n")
		.map((line) => line.slice(66));
	for (const path of [
		...paths,
		".github/license/SHA256SUMS",
		"scripts/architecture/upstream.json",
		"engines/groma/LICENSE",
	]) {
		mkdirSync(dirname(join(temp, path)), { recursive: true });
		copyFileSync(path, join(temp, path));
	}
	process.chdir(temp);
	const stage = () => distribute("stage", temp, sha);
	for (const [path, value, pattern] of [
		["bun.lock", "changed", /inventory changed/],
		[".node-version", "changed", /inventory changed/],
		["flake.nix", "changed", /inventory changed/],
		["scripts/ci/install-scanner-swift.ps1", "changed", /inventory changed/],
		["engines/groma/package.json", '{"license":"MIT"}', /Unexpected DevKit license/],
		[".github/license/fonts/OFL.txt", " ", /Invalid distribution input/],
		[".github/license/LICENSE-groma.md", "truncated", /inventory changed/],
		[".github/license/dependencies.txt", null, /inventory changed/],
	]) {
		if (value === null) rmSync(path);
		else writeFileSync(path, value);
		assert.throws(stage, pattern);
		copyFileSync(join(root, path), path);
	}
	stage();
});

test("scanner packing refuses missing entries, extra assets and mismatched optional runtimes", (t) => {
	const temp = mkdtempSync(join(tmpdir(), "devkit-scanner-"));
	t.after(() => rmSync(temp, { recursive: true, force: true }));
	for (const id of ["typescript", "csharp"]) {
		const dir = join(temp, id);
		mkdirSync(dir);
		const source = JSON.parse(readFileSync(`engines/groma/plugins/scanners/${id}/package.json`, "utf8"));
		const pkg = {
			name: source.name,
			version: source.version,
			license: source.license,
			groma: { scanner: { id, entry: "./missing.js" } },
			devkitAssets: { "entry.js": createHash("sha256").update("test").digest("hex") },
		};
		writeFileSync(join(dir, "entry.js"), "test");
		const reject = (pattern) => {
			writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
			assert.throws(
				() =>
					execFileSync(process.execPath, ["scripts/release/pack-scanner.mjs", id, join(temp, "output"), temp], {
						stdio: "pipe",
					}),
				pattern,
			);
		};
		if (id === "csharp") {
			pkg.optionalDependencies = { [`${source.name}-${process.platform}-${process.arch}`]: "0.0.0" };
			reject(/Wrong optional runtime identity/);
		} else {
			reject(/Missing scanner entry/);
			pkg.groma.scanner.entry = "./entry.js";
			writeFileSync(join(dir, "unexpected.js"), "extra");
			reject(/contents differ from the build inventory/);
		}
	}
});

test("source companion must exist and match the reviewed archive", async (t) => {
	const out = mkdtempSync(join(tmpdir(), "devkit-relink-"));
	t.after(() => rmSync(out, { recursive: true, force: true }));
	await assert.rejects(verifyRelink(out), /ENOENT/);
	writeFileSync(join(out, "DEVKIT-RELINK.tar.gz"), "incomplete");
	await assert.rejects(verifyRelink(out), /incomplete runtime relinking sources/);
});
