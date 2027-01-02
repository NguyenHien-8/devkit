import type { Core } from "../../../app/devkit.ts";
import { modelVersion } from "../domain/coverage-readers.ts";
import { inventoryVersion } from "../domain/inventory.ts";
import {
	cases,
	cleanLabel,
	identity,
	type Sample,
	samples,
	type TestRun,
	validateRun,
} from "../domain/test-results.ts";
import { coverageStore } from "./coverage-store.ts";
import type { QualityResult } from "./run.ts";
import { qualitySource, repositoryIdentity } from "./scope.ts";
export async function saveTests(
	core: Core,
	result: QualityResult,
	signal: AbortSignal,
	snapshot?: string,
	profile?: string,
	task?: { id: string; specification?: string },
	reference?: string,
) {
	const head = result.revision?.head;
	if (!result.provider || !result.capabilities.includes("test") || !head || !result.execution.passes.length) return;
	const { root, project } = await qualitySource(core);
	if (project !== result.scope.project) throw Error("Test owner changed.");
	const provider = result.provider;
	const packageRoot = result.scope.packageRoot;
	const summary = result.summary;
	const raw = result.invocations?.map((i) => i.raw) ?? (result.raw ? [result.raw] : []);
	let truncated = raw.some((r) => r.casesTruncated);
	const rows: Sample[] = [];
	for (const pass of raw) {
		try {
			const batch = pass.cases ?? samples(provider, pass.steps?.find((s) => s.phase === "test")?.stdout ?? pass.stdout);
			for (const item of batch) {
				if (rows.length === 10000) {
					truncated = true;
					break;
				}
				if (typeof item.name !== "string" || typeof item.suite !== "string") throw Error();
				rows.push(item);
			}
		} catch {
			truncated = true;
		}
	}
	const complete =
		["passed", "failed"].includes(result.status) &&
		raw.every((r) => !r.incomplete && !r.reportErrors?.length) &&
		!!(summary.passed || summary.failed) &&
		(result.status === "passed" || !!summary.failed);
	const counts = {
		passed: summary.passed ?? 0,
		failed: summary.failed ?? 0,
		skipped: summary.skipped ?? 0,
		todo: summary.todo ?? 0,
		error: summary.errors ?? 0,
	};
	const limits = { ...counts };
	const valid = rows.every((r) => Object.hasOwn(limits, r.outcome) && --limits[r.outcome] >= 0);
	const platform = result.execution.platform + "-" + result.execution.architecture;
	const selection = identity(
		provider,
		packageRoot,
		result.scope.file,
		result.scope.profile,
		profile,
		result.scope.selection,
		result.scope.coverage,
	);
	const branch = result.branch ? cleanLabel(result.branch) : undefined;
	const run: TestRun = {
		branch,
		version: 1,
		provider,
		toolVersion: cleanLabel(result.version ?? "unknown"),
		platform,
		packageRoot: cleanLabel(packageRoot),
		revision: head,
		profile: profile ?? result.scope.profile,
		task: task?.id,
		specification: task?.specification,
		evidence: result.evidence.verified ? (reference ?? result.evidence.reference) : undefined,
		snapshot,
		status: result.status,
		durationMs: result.durationMs,
		counts,
		cases: valid ? cases(identity(provider, packageRoot), rows) : [],
		truncated: truncated || !valid,
		complete,
		dirty: result.revision?.dirty ?? true,
		selection,
		environment: identity(platform, result.version, result.execution.executable, result.execution.components),
		digest: identity(result.execution.passes),
	};
	const store = await coverageStore(core, signal, "tests");
	if ((await qualitySource(core)).project !== project) throw Error("Test owner changed.");
	return store.publish(
		{
			trust: "unverified",
			campaign: "tests",
			testReference: run.evidence,
			branch,
			packageRoot: run.packageRoot,
			repositories: [repositoryIdentity(core, root)],
			revisions: [head],
			scopes: ["tests"],
			providers: [provider],
			profile: run.profile,
			status: complete ? "complete" : "partial",
			modelVersion,
			inventoryVersion,
			reports: [],
		},
		{ run: validateRun(run) },
		new Map(),
	);
}
