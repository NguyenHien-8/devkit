import type { Core } from "../../../app/devkit.ts";
import { capabilities, type ProfileSelection, qualityVersion, type Selection } from "../domain/provider.ts";
import type { Check } from "../domain/reports.ts";
import { bunTool, test } from "../providers/javascript.ts";
import { execute } from "./execute.ts";
import { fingerprint } from "./fingerprint.ts";
import { probeTool } from "./probe.ts";
import { projectContext } from "./project.ts";
import { rediscover } from "./rediscover.ts";
import { builtins, discover, selectPlan, validateTool } from "./selection.ts";

export type { ProfileSelection, Selection } from "../domain/provider.ts";
export type { Check } from "../domain/reports.ts";
export { type QualityResult, runQuality } from "./run.ts";
export { checkoutRevision, ignoredDigest, ignoredInventory, qualitySource, revisionOutsideTask } from "./scope.ts";

export async function inspectTool(core: Core, request: Selection & { allowExecution: boolean }, signal: AbortSignal) {
	if (request.allowExecution !== true) throw Error("Pass --allow-execution to probe tools.");
	if (!request.provider) throw Error("Specify --provider to probe one tool.");
	const p = await projectContext(core, request.packageRoot);
	const { provider, tool } = await selectPlan(p, request);
	const result = await probeTool(p.root, provider, tool, AbortSignal.any([signal, AbortSignal.timeout(15000)]), {
		remaining: 1024 * 1024,
	});
	return {
		schemaVersion: qualityVersion,
		provider: provider.id,
		compatible: result.status === "passed",
		version: result.version,
		components: result.components,
		pinned: tool.pinned,
		reason: result.reason,
		platform: process.platform,
		architecture: process.arch,
	};
}
export async function inspectQuality(core: Core, packageRoot?: string) {
	const project = await projectContext(core, packageRoot);
	const providers: Array<
		Pick<(typeof builtins)[number], "id" | "capabilities" | "tool" | "languages" | "requirements"> & {
			available: boolean;
			error?: string;
			pinned?: string;
			format?: string;
		}
	> = [];
	for (const provider of builtins) {
		const { id, capabilities, languages, requirements, tool } = provider;
		try {
			const found = await discover(project, provider, provider.native ? { coverage: true } : {});
			if (provider.native && !found) continue;
			providers.push({
				id,
				tool,
				capabilities,
				languages,
				requirements,
				available: Boolean(found),
				pinned: found?.pinned,
				format: found?.native?.report.format,
			});
		} catch (error) {
			providers.push({
				id,
				tool,
				capabilities,
				languages,
				requirements,
				available: false,
				error: error instanceof Error ? error.message : "Invalid project configuration.",
			});
		}
	}
	return {
		schemaVersion: qualityVersion,
		project: project.project,
		packageRoot: packageRoot ?? ".",
		providers,
		defaults: project.policy.providers,
		catalog: builtins
			.filter((p) => p.native)
			.map(({ id, languages, requirements, capabilities }) => ({ id, languages, requirements, capabilities })),
		unsupported: capabilities.filter((c) => !providers.some((p) => p.capabilities.includes(c))),
	};
}

export async function planQuality(core: Core, request: Selection) {
	const project = await projectContext(core, request.packageRoot);
	const { provider, capabilities, tool, coverage } = await selectPlan(project, request);
	return {
		schemaVersion: qualityVersion,
		project: project.project,
		packageRoot: request.packageRoot ?? ".",
		provider: provider.id,
		tool: provider.tool,
		capabilities,
		coverage,
		args: tool.args,
		native: tool.native,
		platform: process.platform,
		architecture: process.arch,
		reportArgs: provider.reports?.args("<private>", coverage),
		pinned: tool.pinned,
		file: request.file,
		profile: request.profile,
		discoveryPending: Boolean(request.profile),
		requiresExecution: true,
	};
}

type Recorded = Omit<Selection, "check"> & { check?: Check | "build"; selection?: ProfileSelection };
async function recordedPlan(core: Core, record: Recorded) {
	const project = await projectContext(core, record.packageRoot);
	if (record.check === "build") {
		if (
			record.packageRoot ||
			record.profile ||
			record.provider ||
			record.capabilities ||
			record.file ||
			record.coverage
		)
			throw new Error("Invalid build selection.");
		const tool = await bunTool(project, "build");
		if (!tool) throw new Error("No build script.");
		return { project, tool: await validateTool(project, test, tool), provider: test };
	}
	const { provider, tool } = await selectPlan(project, { ...record, check: record.check });
	return { project, provider, tool };
}

// Read-only. Recompute the exact resolved selection without invoking its planner.
export async function inspectEvidence(core: Core, record: Recorded, signal?: AbortSignal) {
	return observeRecorded(await recordedPlan(core, record), record, signal);
}
async function observeRecorded(
	{ provider, tool, project }: Awaited<ReturnType<typeof recordedPlan>>,
	record: Recorded,
	signal?: AbortSignal,
) {
	const observed = await fingerprint(
		project,
		provider,
		tool,
		{ file: record.file, profile: record.profile, coverage: record.coverage, capabilities: record.capabilities },
		record.selection,
		signal,
	);
	return { project: project.project, ...observed };
}

// Only the live Continuity run lock authorizes profile rediscovery or the fixed project build.
export async function runManaged(
	core: Core,
	record: Recorded,
	signal: AbortSignal,
	options: { allowExecution: boolean },
) {
	if (
		options.allowExecution !== true ||
		!(record.check === "build" || (record.check === "test" && record.profile && !record.packageRoot))
	)
		throw new Error("Managed execution requires explicit authorization.");
	const plan = await recordedPlan(core, record);
	const { provider, tool, project } = plan;
	const before = await observeRecorded(plan, record, signal);
	const current = await projectContext(core);
	if (current.project !== before.project || current.root !== project.root) throw new Error("Managed project changed.");
	if (record.check === "build") {
		const output = await execute(project.root, [tool.bin, ...tool.args], signal);
		return output.exitCode || output.incomplete ? undefined : before;
	}
	return rediscover(project, provider, tool, { profile: record.profile }, signal);
}

export { analyzeHistory } from "./analyze-history.ts";
export { coverageStore } from "./coverage-store.ts";
export { hashQuality } from "./evidence-store.ts";
export { nativeReport } from "./native-report.ts";
export { inspectStored, type ProfileReport, profileStatus, runProfile, type TaskBinding } from "./orchestrate.ts";
export { qualityPlan } from "./plan.ts";
export { saveNative, saveRollup } from "./snapshots.ts";
export async function configuredProfiles(core: Core) {
	const { policy, project } = await projectContext(core);
	return {
		schemaVersion: qualityVersion,
		project,
		profiles: policy.profiles ?? {},
		policies: policy.policies ?? {},
		coverageGates: policy.coverageGates,
	};
}
