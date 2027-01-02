import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import config from "../../devkit/quality.json";
import type { Observation, Report } from "../../src/features/code-quality/domain/analytics.ts";
import { assessCoverage } from "../../src/features/code-quality/domain/coverage-gates.ts";
import { renderCoverage, unsafe } from "../../src/features/code-quality/domain/coverage-render.ts";
import { effectiveGates } from "../../src/features/code-quality/domain/policy.ts";
import { artifact, sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { commonBase, revisionDiff } from "../../src/features/code-quality/services/patch.ts";
import { readPolicy } from "../../src/features/code-quality/services/project.ts";
import { privateCoverage } from "../../src/features/code-quality/services/snapshots.ts";
import type { ciContext } from "./coverage-context.ts";

type Context = ReturnType<typeof ciContext>;
const files = ["summary.json", "units.json", "lcov.info", "report.json", "report.md", "report.html"] as const;
const hash = (v: unknown) => sha256(JSON.stringify(v));
const sha = /^[0-9a-f]{40}$/;
const profile = "full-coverage";
function observation(
	report: Report,
	excluded: Observation["excluded"],
	selection: string,
	policy: string,
	limitations: string[],
): Observation {
	const id = "campaign:v1:" + hash([report.campaign, report.provenance, policy, selection]);
	return {
		id,
		report,
		profile,
		selection,
		configuration: selection,
		policy,
		trust: "verified-run",
		dirty: false,
		excluded,
		limitations,
	};
}

export async function readBaseline(directory: string, repository: string, revision: string, run: string) {
	ok(sha.test(revision) && /^\d+-\d+$/.test(run));
	deepStrictEqual((await readdir(directory)).sort(), [...files, "handoff.json"].sort());
	const index = JSON.parse(await artifact(join(directory, "handoff.json"), 8192));
	equal(index.schemaVersion, 1);
	equal(index.repository, repository);
	equal(index.revision, revision);
	equal(index.run, run);
	equal(index.verdict, "passed");
	deepStrictEqual(Object.keys(index.files).sort(), [...files].sort());
	const contents: Record<string, string> = {};
	for (const name of files) {
		const data = await artifact(join(directory, name));
		equal(sha256(data), index.files[name]);
		contents[name] = data;
	}
	const summary = JSON.parse(contents["summary.json"] ?? "");
	const assessment = JSON.parse(contents["report.json"] ?? "");
	for (const item of [summary.context, summary.finalContext]) {
		equal(item.repository, repository);
		equal(item.revision, revision);
		equal(item.run, run);
	}
	equal(summary.schemaVersion, 1);
	equal(summary.modelVersion, 1);
	equal(summary.profile, "full");
	equal(summary.status, "complete");
	equal(summary.lcov, index.files["lcov.info"]);
	equal(summary.campaign.revision, revision);
	equal(summary.campaign.campaign, run);
	equal(summary.campaign.owner, repository);
	equal(summary.campaign.repository, repository);
	equal(assessment.schemaVersion, 1);
	equal(assessment.verified, true);
	equal(assessment.verdict, "passed");
	equal(assessment.policy, index.policy);
	equal(assessment.id, index.id);
	equal(assessment.revision, revision);
	equal(assessment.campaign, run);
	equal(assessment.repository, repository);
	const report: Report = { ...summary, units: JSON.parse(contents["units.json"] ?? ""), lcov: contents["lcov.info"] };
	ok(Array.isArray(report.units) && report.units.length === report.nativeFiles);
	deepStrictEqual(report.missing, []);
	deepStrictEqual(report.incompatible, []);
	deepStrictEqual(
		report.provenance.map((o) => o.scope),
		report.campaign.expected,
	);
	for (const o of report.provenance)
		ok(o.owner === repository && o.repository === repository && o.campaign === run && o.revision === revision);
	const prior = observation(report, summary.excluded, summary.selection, summary.inventoryPolicy, summary.limitations);
	equal(prior.id, assessment.observation);
	return prior;
}

export async function publishNative(
	root: string,
	input: string,
	out: string,
	context: Context,
	result: Report,
	summary: Record<string, unknown>,
	excluded: Observation["excluded"],
	limitations: string[],
	scannerSelection: string,
	ids: string[],
	omitted: Record<string, number>,
) {
	const policy = readPolicy(config);
	const name = policy.profiles?.[profile]?.policy;
	ok(name && policy.policies?.[name]);
	const inventoryPolicy = hash([policy.modules, policy.languages, policy.include, policy.exclude]);
	const selection = hash([summary.plan, context.platform, ids]);
	const report = privateCoverage(result);
	const current = observation(report, excluded, selection, inventoryPolicy, limitations);
	const env = process.env;
	const base = env.DEVKIT_COVERAGE_BASE;
	const head = env.DEVKIT_PR_HEAD;
	const signal = AbortSignal.timeout(30000);
	let diff: Awaited<ReturnType<typeof revisionDiff>> | undefined;
	let prior: Observation | undefined;
	let reason: string | undefined;
	if (base && sha.test(base)) {
		try {
			let from = base;
			if (head) {
				ok(sha.test(head));
				if (head !== context.revision) {
					const parents = execFileSync(
						"git",
						["--no-replace-objects", "rev-list", "--parents", "-1", context.revision],
						{ cwd: root, encoding: "utf8", timeout: 5000 },
					)
						.trim()
						.split(" ");
					deepStrictEqual(parents, [context.revision, base, head]);
				} else from = await commonBase(root, base, context.revision, signal);
			}
			equal(await commonBase(root, from, context.revision, signal), from);
			diff = await revisionDiff(root, from, context.revision, signal);
		} catch {
			reason = "history-unavailable";
		}
		if (diff) {
			try {
				const dir = join(input, "reference");
				const run = (await artifact(join(dir, "baseline-run.txt"), 80)).trim();
				prior = await readBaseline(join(dir, "baseline"), context.repository, diff.base, run);
			} catch {
				limitations.push("No verified baseline artifact for this exact base.");
			}
		}
	} else reason = "missing-base";
	const assessment = assessCoverage({
		current,
		prior,
		reason,
		diff,
		profile,
		policy: name,
		rules: policy.policies[name],
		gates: effectiveGates(policy, profile),
		verified: true,
		details: true,
	});
	const lcov = renderCoverage(assessment, "lcov", result.lcov);
	const markdown = renderCoverage(assessment, "markdown");
	const { units, lcov: _lcov, ...compact } = report;
	const manifest = {
		...summary,
		...compact,
		excluded,
		omitted,
		limitations,
		lcov: sha256(lcov),
		scannerSelection,
		ids,
		selection,
		inventoryPolicy,
	};
	const data = {
		"summary.json": JSON.stringify(manifest),
		"units.json": JSON.stringify(units),
		"lcov.info": lcov,
		"report.json": renderCoverage(assessment, "json"),
		"report.md": markdown,
		"report.html": renderCoverage(assessment, "html"),
	};
	for (const s of [...report.identity, ...excluded]) ok(!unsafe(s.path));
	const handoff = {
		schemaVersion: 1,
		repository: context.repository,
		revision: context.revision,
		run: context.run,
		id: assessment.id,
		policy: assessment.policy,
		verdict: assessment.verdict,
		files: Object.fromEntries(files.map((n) => [n, sha256(data[n])])),
	};
	const destination = assessment.verdict === "passed" ? out : out + "-diagnostic";
	await mkdir(destination);
	for (const [file, content] of Object.entries({ ...data, "handoff.json": JSON.stringify(handoff) })) {
		const path = join(destination, file);
		await writeFile(path, content, { flag: "wx" });
		equal(sha256(await artifact(path)), sha256(content));
	}
	return { assessment, markdown };
}
