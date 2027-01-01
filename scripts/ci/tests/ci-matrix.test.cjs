const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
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

it("exports full coverage and JUnit from the same required invocation", () => {
	const { steps } = workflow("ci.yml").jobs.test;
	const install = steps.findIndex((step) => step.run?.includes("bun install --cwd engines/groma/plugins"));
	const prepare = steps.findIndex((step) => step.run?.includes("prepare-tests.sh"));
	assert.ok(install >= 0 && prepare > install);
	const runs = steps.filter((step) => step.run?.includes("run-ci-tests.ts"));
	assert.equal(runs.length, 1);
	assert.match(runs[0].run, /test_profile.*== full[\s\S]*--coverage-dir=.*devkit-coverage/);
	assert.match(runs[0].run, /--reporter=junit --reporter-outfile=test-results.xml.*coverage\[@\]/);
	const upload = steps.find((step) => step.with?.path?.endsWith("/devkit-coverage/"));
	assert.match(upload.if, /always\(\).*test_profile == 'full'/);
	assert.match(upload.with.name, /github.sha/);
	assert.equal(upload.with["if-no-files-found"], "error");
});

it("limits Codecov to the verified full artifact for the tested SHA", (t) => {
	const ci = workflow("ci.yml");
	const job = ci.jobs.codecov;
	assert.equal(job.needs, "coverage");
	assert.deepEqual(ci.jobs.coverage.needs, ["test", "build-test"]);
	assert.deepEqual(ci.jobs.coverage.permissions, { contents: "read" });
	const downloads = ci.jobs.coverage.steps.filter((s) => s.uses?.startsWith("actions/download-artifact@"));
	assert.deepEqual(
		downloads.map((d) => d.with.name ?? d.with.pattern),
		["coverage-full", "coverage-tooling", "scanner-coverage-raw"].map((name) => `${name}-\${{ github.sha }}`),
	);
	assert.ok(ci.jobs.coverage.steps.some((s) => s.run?.includes("validate-coverage.ts") && !s["continue-on-error"]));
	assert.match(job.if, /head.repo.full_name == github.repository/);
	assert.match(job.if, /pull_request.user.login != 'dependabot\[bot\]'/);
	assert.deepEqual(job.permissions, { contents: "read", "id-token": "write" });
	assert.equal(ci.permissions["id-token"], undefined);
	assert.equal(ci.jobs.test.permissions?.["id-token"], undefined);
	const [, checkout, download, verify, upload] = job.steps;
	assert.equal(checkout.with["persist-credentials"], false);
	assert.match(download.with.name, /^coverage-verified-\$\{\{ github\.sha \}\}$/);
	assert.equal(download.with.path, verify["working-directory"]);
	assert.match(upload.uses, /^codecov\/codecov-action@[a-f0-9]{40}$/);
	assert.equal(upload.with.files, `${download.with.path}/lcov.info`);
	assert.match(upload.with.override_commit, /^\$\{\{ github\.sha \}\}$/);
	for (const key of ["disable_search", "disable_file_fixes", "use_oidc"]) assert.equal(upload.with[key], true);
	assert.equal(upload.with.plugins, "noop");
	assert.equal(upload.with.token, undefined);
	assert.ok(!verify["continue-on-error"] && !upload.if);

	const cwd = mkdtempSync(path.join(tmpdir(), "devkit-upload-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	const script = /^node <<'NODE'\n([\s\S]+)\nNODE\n?$/.exec(verify.run)[1];
	const head = "a".repeat(40);
	const summary = path.join(cwd, "step.md");
	const lcov = "TN:\nSF:src/sample.ts\nDA:1,1\nLF:1\nLH:1\nend_of_record\n";
	const valid = {
		profile: "full",
		status: "complete",
		incompatible: [],
		missing: [],
		campaign: {
			repository: "example/test",
			revision: head,
			campaign: "123-1",
			expected: ["architecture", "core", "dom", "tooling"],
		},
		provenance: ["architecture", "core", "dom", "tooling"].map((scope) => ({ scope })),
		revision: { head, dirty: false },
		passes: ["architecture", "core", "dom"].map((name) => ({ name, status: "passed", exitCode: 0, changed: false })),
		lcov: createHash("sha256").update(lcov).digest("hex"),
		totals: { lines: 1, covered: 1, measured: 1, uncovered: 0, unmeasured: 2, unsupported: 3 },
	};
	function check(report) {
		writeFileSync(path.join(cwd, "summary.json"), JSON.stringify(report));
		execFileSync(process.execPath, ["-e", script], {
			cwd,
			stdio: "pipe",
			env: {
				...process.env,
				GITHUB_SHA: head,
				GITHUB_REPOSITORY: "example/test",
				GITHUB_RUN_ID: "123",
				GITHUB_RUN_ATTEMPT: "1",
				GITHUB_STEP_SUMMARY: summary,
			},
		});
	}
	assert.throws(() => check(valid));
	writeFileSync(path.join(cwd, "lcov.info"), lcov);
	check(valid);
	assert.match(readFileSync(summary, "utf8"), /Unmeasured: 2. Unsupported: 3/);
	for (const change of [
		{ status: "partial" },
		{ incompatible: ["a.ts"] },
		{ missing: ["dom"] },
		{ provenance: [] },
		{ campaign: { ...valid.campaign, campaign: "122-1" } },
		{ profile: "platform" },
		{ revision: { head, dirty: true } },
		{ revision: { head: "b".repeat(40), dirty: false } },
		{ passes: valid.passes.slice(1) },
		{ lcov: "corrupt" },
		{ totals: { ...valid.totals, covered: 2 } },
		{ totals: { ...valid.totals, unsupported: "3" } },
	])
		assert.throws(() => check({ ...valid, ...change }));
	for (const change of [{ status: "failed" }, { changed: true }, { exitCode: 1 }]) {
		const report = structuredClone(valid);
		Object.assign(report.passes[1], change);
		assert.throws(() => check(report));
	}
});

it("shares scanner upgrades with a mandatory full test job in CI only", () => {
	const ci = workflow("ci.yml").jobs;
	const qualification = (job) => job.steps.find((step) => step.uses === "./.github/actions/qualify-scanners");
	assert.ok(ci.test.strategy.matrix.include.some((row) => row.test_profile === "full"));
	assert.ok(!ci.test["continue-on-error"]);
	assert.ok(!ci.test.steps.find((step) => step.run?.includes("run-ci-tests.ts"))["continue-on-error"]);
	assert.equal(qualification(ci["build-test"]).env.DEVKIT_TEST_FULL_PROFILE, "1");
	assert.match(qualification(ci["build-test"]).env.DEVKIT_SCANNER_COVERAGE_DIR, /bun-linux-x64/);
	const upload = ci["build-test"].steps.find((step) => step.with?.path?.endsWith("/scanner-coverage/"));
	assert.match(upload.if, /always\(\)/);
	assert.equal(qualification(workflow("release.yml").jobs.build).env?.DEVKIT_TEST_FULL_PROFILE, undefined);
	assert.equal(qualification(workflow("release.yml").jobs.build).env?.DEVKIT_SCANNER_COVERAGE_DIR, undefined);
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
