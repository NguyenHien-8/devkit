const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { it } = require("node:test");
const yaml = createRequire(require.resolve("gray-matter"))("js-yaml");

function workflow(file) {
	return yaml.load(readFileSync(path.join(__dirname, "../../../.github/workflows", file), "utf8"));
}

it("queues main and PR publications together without cancelling pending Pages updates", () => {
	const architecture = workflow("architecture.yml");
	// Check every queue in the file covered by the actionlint exception, including YAML aliases.
	assert.equal(architecture.concurrency?.queue, undefined);
	const queued = {};
	for (const [name, job] of Object.entries(architecture.jobs)) {
		if (job.concurrency?.queue !== undefined) queued[name] = job.concurrency;
	}
	const pages = { group: "pages", queue: "max" };
	assert.deepEqual(queued, { "publish-site": pages, "publish-comparison": pages });
});

it("uses one Apple Silicon runner for both platform tests and the native build", () => {
	const ci = workflow("ci.yml").jobs;
	const builds = ci["build-test"];
	const targets = builds.strategy.matrix.include;
	const releaseTargets = workflow("release.yml").jobs.build.strategy.matrix.include;
	assert.deepEqual(
		targets.map(({ os, target }) => ({ os, target })),
		releaseTargets,
	);

	const arm = targets.find(({ target }) => target === "bun-darwin-arm64");
	// Keep release labels and job identities stable. Only a rerun uses another image.
	assert.deepEqual(
		targets.filter((row) => row.retry_runner),
		[arm],
	);
	assert.equal(arm.retry_runner, "macos-15");
	assert.match(builds["runs-on"], /^\$\{\{ github\.run_attempt != '1' && matrix\.retry_runner \|\| matrix\.os \}\}$/);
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

it("selects the scanner JDK after the Windows Swift installer and verifies both Java targets", () => {
	const action = yaml.load(
		readFileSync(path.join(__dirname, "../../../.github/actions/qualify-scanners/action.yml"), "utf8"),
	);
	const steps = action.runs.steps;
	const swift = steps.findIndex((step) => step.run?.includes("install-scanner-swift.ps1"));
	const jdk = steps.findIndex((step) => step.uses?.startsWith("actions/setup-java@"));
	const verify = steps.findIndex((step) => step.run?.includes("bin/javac"));
	const build = steps.findIndex((step) => step.run?.includes("qualify-scanners.ts") && !step.run.includes("--plan"));
	assert.ok(swift >= 0 && jdk > swift && verify > jdk && build > verify);
	for (const target of [21, 25]) assert.ok(steps[verify].run.includes(`--release ${target}`));
});
