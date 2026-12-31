const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { it } = require("node:test");

it("checks a release without modifying it and syncs only the product version during preparation", (t) => {
	const cwd = mkdtempSync(join(tmpdir(), "devkit-release-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	const run = (...args) =>
		execFileSync(process.execPath, [require.resolve("../product-version.cjs"), ...args], {
			cwd,
			encoding: "utf8",
			stdio: "pipe",
		}).trim();
	const root = join(cwd, "package.json");
	const path = join(cwd, "engines/groma/package.json");
	mkdirSync(join(cwd, "engines/groma"), { recursive: true });
	const engine = { name: "@devkit/architecture", version: "1.1.0", scannerHost: "1.0.0" };
	writeFileSync(root, JSON.stringify({ version: "1.2.0" }));
	writeFileSync(path, JSON.stringify(engine));
	assert.throws(() => run(), /must match DevKit 1\.2\.0/);
	assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), engine);
	assert.equal(run("--sync"), "1.2.0");
	assert.equal(run(), "1.2.0");
	assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { ...engine, version: "1.2.0" });
	writeFileSync(root, JSON.stringify({ version: "1.3" }));
	assert.throws(() => run("--sync"), /Invalid package.json version/);
	assert.equal(JSON.parse(readFileSync(path, "utf8")).version, "1.2.0");
});
