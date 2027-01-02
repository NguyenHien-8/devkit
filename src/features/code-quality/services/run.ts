import { createHash } from "node:crypto";
import type { Core } from "../../../app/devkit.ts";
import { aggregateCoverage } from "../domain/campaign.ts";
import { compatibleLines, lineSummary, outsideCheckout } from "../domain/coverage.ts";
import { coverageInventory, packageOf, sourceInventory } from "../domain/inventory.ts";
import {
	type Evidence,
	type ExecutionPlan,
	type Invocation,
	type Provider,
	type QualityRequest,
	qualityVersion,
	type Status,
} from "../domain/provider.ts";
import type { Output } from "../domain/reports.ts";
import { invoke } from "./collect.ts";
import { defaultOutputBytes, execute, type OutputBudget } from "./execute.ts";
import { fingerprint } from "./fingerprint.ts";
import { projectContext } from "./project.ts";
import { repositoryIdentity, revision, sourcePaths } from "./scope.ts";
import { builtins, selectPlan, Unavailable } from "./selection.ts";
import { nativeCapture } from "./snapshots.ts";

export async function runQuality(
	core: Core,
	request: QualityRequest,
	cancel: AbortSignal,
	providers: readonly Provider[] = builtins,
	sharedBudget?: OutputBudget,
) {
	const timeout = request.timeoutMs ?? 3600000;
	const remaining = request.maxOutputBytes ?? defaultOutputBytes;
	for (const value of [timeout, remaining])
		if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647)
			throw new Error("Quality limits must be positive integers up to 2147483647.");
	const deadline = new AbortController();
	const timer = setTimeout(
		() => deadline.abort(new DOMException("Quality deadline exceeded.", "TimeoutError")),
		timeout,
	);
	try {
		return await checkProject(
			core,
			request,
			AbortSignal.any([cancel, deadline.signal]),
			deadline.signal,
			sharedBudget ?? { remaining },
			providers,
		);
	} finally {
		clearTimeout(timer);
	}
}

async function checkProject(
	core: Core,
	request: QualityRequest,
	signal: AbortSignal,
	deadline: AbortSignal,
	budget: OutputBudget,
	providers: readonly Provider[],
) {
	if (request.allowExecution !== true)
		throw new Error("Only run trusted project tools and tests. Pass --allow-execution to authorize this check.");
	const { file, profile } = request;
	const coverage = request.coverage || request.capabilities?.includes("coverage");

	const start = performance.now();
	const context = await projectContext(core, request.packageRoot);
	const { root, source, project } = context;
	let resolved: ExecutionPlan | undefined;
	let before: Awaited<ReturnType<typeof revision>> = null;
	let observed: Awaited<ReturnType<typeof fingerprint>> | undefined;
	let version: string | null = null;
	let probe: Output | undefined;
	let plan: Output | undefined;
	let selection: Invocation[] | undefined;
	let sources: ReturnType<typeof sourceInventory> | undefined;
	const runs: Awaited<ReturnType<typeof invoke>>[] = [];
	const finish = (outcome: Status, detail?: string) => {
		const status: Status = deadline.aborted || budget.exceeded ? "error" : signal.aborted ? "cancelled" : outcome;
		const reason = deadline.aborted
			? "Quality deadline exceeded."
			: budget.exceeded
				? "Quality output limit exceeded."
				: detail;
		const single = profile ? undefined : runs[0]?.result;
		const summary: Record<string, number> = {};
		for (const { result } of runs)
			for (const [key, n] of Object.entries(result.summary)) summary[key] = (summary[key] ?? 0) + n;
		let issue: string | undefined;
		if (status !== "passed") issue = status;
		else if (!before?.head) issue = "unversioned";
		else if (before.submodules) issue = "unverified-submodules";
		const excluded = runs.flatMap((r) => r.result.coverage?.excluded ?? []);
		if (!issue && excluded.some((path) => !outsideCheckout(root, path))) issue = "unresolved-source";
		const lines =
			coverage && (!issue || (status === "failed" && runs.every((r) => r.result.coverage)))
				? compatibleLines(runs.map((r) => r.lines))
				: undefined;
		if (lines?.incompatible.length) issue = "incompatible-coverage";
		let campaign: ReturnType<typeof aggregateCoverage> | undefined;
		if (lines && sources && before?.head && version && resolved && runs.length) {
			const contextId = {
				owner: project,
				repository: repositoryIdentity(core, source),
				revision: before.head,
				campaign: "local",
				expected: runs.map((r) => r.result.name),
			};
			const selected = request.packageRoot ?? ".";
			const qualify = (path: string) => (selected === "." ? path : selected + "/" + path);
			const allowed = new Set(sources.files.filter((f) => f.supported).map((f) => f.path));
			const packageRoots = new Set([...sources.roots].map(qualify));
			const paths = sources.files.map((f) => ({
				...f,
				path: qualify(f.path),
				language: sources?.language.get(f.path),
				packageRoot: sources && packageOf(qualify(f.path), packageRoots),
			}));
			const parts = runs.map((r) => ({
				origin: {
					...contextId,
					provider: resolved?.provider.id ?? "unknown",
					version: version ?? "unknown",
					platform: process.platform + "-" + process.arch,
					packageRoot: request.packageRoot ?? ".",
					scope: r.result.name,
					executionDigest: r.result.artifacts.find((a) => a.kind === "junit")?.digest,
					format: "lcov" as const,
					digest: r.result.artifacts.find((a) => a.kind === "lcov")?.digest ?? "",
				},
				files: r.measurements.filter((f) => allowed.has(f.path)).map((f) => ({ ...f, path: qualify(f.path) })),
			}));
			try {
				campaign = aggregateCoverage(contextId, paths, parts);
				if (campaign.status !== "complete" || campaign.lineExport === "incomplete") issue = "incomplete-coverage";
			} catch {
				issue = "invalid-coverage-provenance";
			}
		}
		const inventory =
			lines && sources
				? {
						...coverageInventory(sources.files, lines.merged),
						campaign,
						measuredScopes: runs
							.filter((run) => sources?.files.some((s) => s.supported && run.lines.get(s.path)?.size))
							.map((run) => run.result.name),
						excluded: sources.excluded,
						incompatible: lines.incompatible,
					}
				: undefined;
		// A project-only inventory cannot certify the whole invocation.
		if (!issue && excluded.length) issue = "unresolved-source";
		const aggregate = profile && !issue && lines ? lineSummary(lines.merged) : undefined;
		const limitations = [...(observed?.limitations ?? [])];
		if (before?.submodules) limitations.push("unverified-submodules");
		if (before?.ignored) limitations.push("ignored-paths");
		const provider = resolved?.provider ?? providers.find((p) => p.id === (request.provider ?? request.check));
		const check = provider?.id ?? request.check ?? request.provider ?? "unknown";
		const artifacts = runs.map(({ result: r }) => ({
			name: r.name,
			exitCode: r.raw.exitCode,
			status: r.status,
			artifacts: r.artifacts,
		}));
		const evidence: Evidence = {
			reference: !issue
				? "quality:v1:" +
					createHash("sha256")
						.update(
							JSON.stringify([
								project,
								check,
								resolved?.capabilities,
								version,
								before,
								observed?.fingerprint,
								artifacts,
							]),
						)
						.digest("hex")
				: undefined,
			verified: !issue,
			reusable: !issue && !before?.dirty && !limitations.length,
			inputs: observed?.fingerprint,
			limitations,
			reason: issue ?? (before?.dirty ? "dirty" : limitations.length ? "unverified-inputs" : undefined),
		};
		return {
			check,
			...(campaign && { policyDigest: createHash("sha256").update(JSON.stringify(context.policy)).digest("hex") }),
			schemaVersion: qualityVersion,
			provider: provider?.id,
			tool: provider?.tool ?? null,
			capabilities: resolved?.capabilities ?? [],
			execution: {
				platform: process.platform,
				architecture: process.arch,
				executable: observed?.executable,
				passes: artifacts,
			},
			version,
			revision: before,
			scope: {
				project,
				packageRoot: request.packageRoot ?? ".",
				file,
				profile,
				coverage: Boolean(coverage),
				selection: observed?.selection,
				files: profile ? undefined : runs[0]?.tested,
			},
			status,
			reason,
			evidence,
			durationMs: Math.round(performance.now() - start),
			findings: runs.flatMap((r) => r.result.findings),
			summary,
			probe,
			plan,
			raw: single?.raw ?? null,
			coverage: single?.coverage,
			invalidLcov: single?.invalidLcov,
			invocations: profile ? runs.map((r) => r.result) : undefined,
			aggregate,
			inventory,
		};
	};
	try {
		signal.throwIfAborted();

		before = await revision(source, signal);
		const execution = await selectPlan(context, request, providers);
		resolved = execution;
		const { provider, tool } = execution;
		const paths = coverage && before?.head ? await sourcePaths(root, signal) : undefined;
		if (paths) sources = sourceInventory(paths, provider.languages, context.policy, request.packageRoot);
		const observe = (passes?: Invocation[], inventory?: string[]) =>
			fingerprint(context, provider, tool, request, passes, signal, inventory);
		observed = await observe(undefined, paths);
		probe = await execute(root, [tool.bin, ...(provider.versionArgs ?? ["--version"])], signal, {}, budget);
		if (signal.aborted) return finish("cancelled");
		if (probe.incomplete || probe.exitCode !== 0) return finish("error", "Tool version probe failed.");
		try {
			version = provider.version(probe);
		} catch {
			return finish("invalid-report", "Invalid tool version.");
		}
		if (tool.pinned && version !== tool.pinned)
			return finish("unavailable", "Tool version differs from project requirements.");
		async function unchanged() {
			const after = await projectContext(core, request.packageRoot);
			if (
				after.project !== project ||
				after.root !== root ||
				JSON.stringify(after.policy) !== JSON.stringify(context.policy)
			)
				return false;
			const current = await selectPlan(after, request, providers);
			return (
				current.provider.id === provider.id &&
				JSON.stringify(current.tool) === JSON.stringify(tool) &&
				JSON.stringify(before) === JSON.stringify(await revision(source, signal)) &&
				JSON.stringify(observed) === JSON.stringify(await observe(selection))
			);
		}
		if (!(await unchanged().catch(() => false)))
			return finish("stale", "Project or tool changed during version discovery.");
		let passes: Invocation[] = [{ name: provider.id, args: tool.args }];
		if (profile && provider.profile) {
			plan = await execute(root, [tool.bin, ...tool.args], signal, {}, budget);
			if (signal.aborted) return finish("cancelled");
			if (plan.incomplete || plan.exitCode) return finish("error", "Profile discovery failed.");
			try {
				passes = await provider.profile.parse(context, plan.stdout);
				if (!passes.length) throw new Error("Empty profile.");
			} catch {
				return finish("invalid-report", "Invalid or out-of-scope test profile.");
			}
			if (!(await unchanged().catch(() => false))) return finish("stale", "Inputs changed during profile discovery.");
			selection = passes;
			observed = await observe(selection);
		}
		const capture = request.persistCoverage && paths ? await nativeCapture(core, project, paths, signal) : undefined;
		for (const pass of passes) {
			if (signal.aborted) return finish("cancelled");
			runs.push(await invoke(root, execution, pass, signal, budget, capture));
			if (budget.exceeded) return finish("error");
			if (signal.aborted) return finish("cancelled");
			if (!(await unchanged().catch(() => false)))
				return finish("stale", "Project or check inputs changed or could no longer be verified.");
		}
		if (signal.aborted) return finish("cancelled");
		if (runs.some((r) => r.result.status === "invalid-report"))
			return finish("invalid-report", "Missing or invalid tool report. Inspect raw diagnostics.");
		return finish(runs.some((r) => r.result.status === "failed") ? "failed" : "passed");
	} catch (error) {
		if (signal.aborted) return finish("cancelled");
		if (error instanceof Unavailable) return finish("unavailable", error.message);
		return finish("error", error instanceof Error ? error.message : "Check execution failed.");
	}
}

export type QualityResult = Awaited<ReturnType<typeof runQuality>>;
