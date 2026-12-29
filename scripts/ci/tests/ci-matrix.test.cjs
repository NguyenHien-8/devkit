const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { it } = require("node:test");
const yaml = createRequire(require.resolve("gray-matter"))("js-yaml");

function jobs(file) {
	return yaml.load(readFileSync(path.join(__dirname, "../../../.github/workflows", file), "utf8")).jobs;
}

it("uses one Apple Silicon runner for both platform tests and the native build", () => {
	const ci = jobs("ci.yml");
	const builds = ci["build-test"];
	const targets = builds.strategy.matrix.include;
	const releaseTargets = jobs("release.yml").build.strategy.matrix.include;
	assert.deepEqual(
		targets.map(({ os, target }) => ({ os, target })),
		releaseTargets,
	);

	const arm = targets.find(({ target }) => target === "bun-darwin-arm64");
	// Keep release labels and job identities stable. Only the first CI attempt uses another image.
	assert.deepEqual(
		targets.filter((row) => row.first_runner),
		[arm],
	);
	assert.equal(arm.first_runner, "macos-15");
	assert.equal(arm.os, "macos-latest");
	const allocations = [...ci.test.strategy.matrix.include, ...targets].filter(({ os }) => os === arm.os);
	assert.equal(allocations.length, 1, "macOS ARM64 should only be requested once");
	assert.equal(arm.test_profile, "platform");
	assert.ok(arm.test_workers > 0);

	const run = (job) => job.steps.find((step) => step.run?.includes("scripts/ci/run-ci-tests.ts"));
	const tests = run(builds);
	assert.equal(tests.run, run(ci.test).run);
	assert.deepEqual(tests.env, run(ci.test).env);
	assert.ok(!tests["continue-on-error"]);
	const upload = builds.steps.find((step) => step.with?.path === "test-results*.xml");
	assert.ok(builds.steps.indexOf(upload) > builds.steps.indexOf(tests));
	assert.match(upload.if, /always\(\)/);
	assert.equal(upload.with["if-no-files-found"], "error");
});
