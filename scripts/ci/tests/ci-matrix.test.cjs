const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { it } = require("node:test");
const yaml = createRequire(require.resolve("gray-matter"))("js-yaml");

function workflow(file) {
	return yaml.load(readFileSync(path.join(__dirname, "../../../.github/workflows", file), "utf8"));
}

it("selects the checkout's Node version before running project scripts in every workflow", () => {
	const pin = ".node-version";
	assert.match(readFileSync(path.join(__dirname, "../../..", pin), "utf8").trim(), /^\d+\.\d+\.\d+$/);
	for (const file of ["ci.yml", "architecture.yml", "release.yml"]) {
		for (const [job, { steps }] of Object.entries(workflow(file).jobs)) {
			const checkout = steps.findIndex((step) => step.uses?.startsWith("actions/checkout@"));
			if (checkout === -1) continue;
			const setup = steps.findIndex((step) => step.uses?.startsWith("actions/setup-node@"));
			const script = steps.findIndex((step, index) => index > checkout && /\bnode\s+scripts\//.test(step.run));
			assert.ok(setup > checkout && (script === -1 || setup < script), `${file} / ${job}`);
			assert.equal(steps[setup].with["node-version-file"], pin);
			assert.equal(steps[setup].with["node-version"], undefined);
		}
	}
});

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

it("requires read-only native verification and retention for the tested SHA", () => {
	const ci = workflow("ci.yml");
	const job = ci.jobs.coverage;
	assert.deepEqual(ci.jobs.coverage.needs, ["test", "build-test", "coverage-base"]);
	assert.deepEqual(ci.jobs.coverage.permissions, { contents: "read" });
	const downloads = ci.jobs.coverage.steps.filter((s) => s.uses?.startsWith("actions/download-artifact@"));
	assert.deepEqual(
		downloads.map((d) => d.with.name ?? d.with.pattern),
		["coverage-full", "coverage-tooling", "scanner-coverage-raw", "coverage-base"].map(
			(name) => `${name}-\${{ github.sha }}`,
		),
	);
	assert.ok(ci.jobs.coverage.steps.some((s) => s.run?.includes("validate-coverage.ts") && !s["continue-on-error"]));
	assert.equal(ci.permissions["id-token"], undefined);
	assert.equal(ci.jobs.test.permissions?.["id-token"], undefined);
	assert.equal(job.if, undefined);
	assert.equal(job.steps.find((s) => s.uses?.startsWith("actions/checkout@")).with["persist-credentials"], false);
	const upload = job.steps.at(-1);
	assert.match(upload.uses, /^actions\/upload-artifact@/);
	assert.match(upload.with.name, /^coverage-verified-\$\{\{ github\.sha \}\}$/);
	assert.match(upload.with.path, /^\$\{\{ runner\.temp \}\}\/verified\/$/);
	assert.equal(upload.with["if-no-files-found"], "error");
	assert.ok(!upload.if && !upload["continue-on-error"]);
});

it("isolates coverage baseline and updates a single current bot report without running PR code", () => {
	const ci = workflow("ci.yml");
	assert.deepEqual(ci.permissions, { contents: "read" });
	const base = ci.jobs["coverage-base"];
	assert.deepEqual(base.permissions, { actions: "read" });
	assert.ok(!base.steps.some((s) => s.uses?.includes("checkout")));
	assert.match(base.steps[1].run, /event=push&branch=main&status=success&head_sha=/);
	const job = ci.jobs["coverage-comment"];
	assert.deepEqual(job.permissions, { "pull-requests": "write" });
	assert.match(job.if, /head\.repo\.full_name == github\.repository/);
	assert.ok(!job.steps.some((s) => s.uses));
	assert.equal(job.needs, "coverage");
	assert.equal(job.concurrency["cancel-in-progress"], false);
	const code = /^node <<'NODE'\n([\s\S]+)\nNODE\n?$/.exec(job.steps[1].run)[1];
	const env = {
		GITHUB_REPOSITORY: "org/project",
		GITHUB_RUN_ID: "22",
		GITHUB_RUN_ATTEMPT: "1",
		HEAD_SHA: "head",
		BASE_SHA: "base",
		PR: "8",
		LINES: "1/2",
		RESULT: "success",
		VERDICT: "passed",
	};
	const writes = [];
	let comments = [];
	let fallback = false;
	const api = {
		execFileSync: (_bin, argv) => {
			if (argv[1].includes("?per_page")) return JSON.stringify([comments]);
			if (argv[1].includes("/pulls/"))
				return JSON.stringify({
					state: "open",
					head: { repo: { full_name: "org/project" }, sha: "head" },
					base: { sha: "base" },
				});
			writes.push(argv);
			return "{}";
		},
	};
	const execute = (extra = {}, forbidden = false) =>
		require("node:vm").runInNewContext(code, {
			process: {
				env: { ...env, ...extra },
				exit: () => {
					throw Error("stale");
				},
			},
			require: (name) =>
				name === "node:fs"
					? {
							appendFileSync: () => {
								fallback = true;
							},
						}
					: forbidden
						? {}
						: api,
		});
	execute();
	assert.equal(writes[0][3], "POST");
	assert.equal(fallback, false);
	comments = [{ id: 1, user: { login: "github-actions[bot]" }, body: writes[0].at(-1).slice(5) }];
	execute();
	execute({ GITHUB_RUN_ID: "21" });
	execute({ GITHUB_RUN_ID: "23", HEAD_SHA: "old" });
	execute({ GITHUB_RUN_ID: "23", BASE_SHA: "old" });
	assert.equal(writes.length, 1);
	execute({ GITHUB_RUN_ATTEMPT: "2", LINES: "::error::secret", RESULT: "failure", VERDICT: "blocked" });
	assert.equal(writes[1][3], "PATCH");
	assert.match(writes[1][1], /comments\/1$/);
	assert.match(writes[1].at(-1), /blocked/);
	assert.doesNotMatch(writes[1].at(-1), /secret/);
	fallback = false;
	execute({}, true);
	assert.ok(fallback);
	assert.equal(writes.length, 2);
});
it("limits Codecov to the verified main push report and isolates its upload permission", () => {
	const { jobs } = workflow("ci.yml");
	const job = jobs.codecov;
	assert.equal(job.needs, "coverage");
	assert.equal(
		job.if,
		"github.event_name == 'push' && github.repository == 'NguyenHien-8/devkit' && github.ref == 'refs/heads/main'",
	);
	assert.deepEqual(job.permissions, { contents: "read", "id-token": "write" });
	assert.deepEqual(
		Object.keys(jobs).filter((id) => jobs[id].permissions?.["id-token"]),
		["codecov"],
	);
	const [trust, checkout, setup, download, verify, upload, warning] = job.steps;
	assert.equal(trust.run, jobs.coverage.steps[0].run);
	assert.equal(checkout.with["persist-credentials"], false);
	for (const step of job.steps.filter((s) => s.uses)) assert.match(step.uses, /@[a-f0-9]{40}$/);
	assert.match(setup.uses, /^actions\/setup-node@/);
	assert.match(download.uses, /^actions\/download-artifact@[a-f0-9]{40}$/);
	assert.deepEqual(download.with, { name: jobs.coverage.steps.at(-1).with.name, path: "${{ runner.temp }}/verified" });
	assert.equal(verify["working-directory"], download.with.path);
	assert.ok(!verify.if && !verify["continue-on-error"] && !upload.if);
	assert.match(upload.uses, /^codecov\/codecov-action@[a-f0-9]{40}$/);
	assert.deepEqual(upload.with, {
		use_oidc: true,
		override_commit: "${{ github.sha }}",
		files: `${download.with.path}/lcov.info`,
		disable_search: true,
		disable_file_fixes: true,
		plugins: "noop",
		disable_telem: true,
		fail_ci_if_error: true,
	});
	assert.equal(upload["continue-on-error"], true);
	assert.equal(warning.if, `steps.${upload.id}.outcome == 'failure'`);
	assert.match(warning.run, /::warning::/);
	const config = yaml.load(readFileSync(path.join(__dirname, "../../../codecov.yml"), "utf8"));
	assert.equal(config.coverage.status.project.default.informational, true);
	assert.equal(config.comment, false);
	const readme = readFileSync(path.join(__dirname, "../../../README.md"), "utf8");
	assert.ok(
		readme.includes(
			'<a href="https://app.codecov.io/gh/NguyenHien-8/devkit"><img src="https://codecov.io/gh/NguyenHien-8/devkit/branch/main/graph/badge.svg"',
		),
	);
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
