import type { Core } from "../../../app/devkit.ts";
import { coverageMetrics, effectiveGates, key, type Step } from "../domain/policy.ts";
import type { Project, Provider, Selection } from "../domain/provider.ts";
import { hashQuality } from "./evidence-store.ts";
import { defaultOutputBytes } from "./execute.ts";
import { projectContext } from "./project.ts";
import { builtins, selectPlan, Unavailable } from "./selection.ts";

export type Job = {
	request: Selection;
	provider?: string;
	native?: import("../domain/provider.ts").NativePlan;
	identity: string;
	steps: Step[];
	after: string[];
	pending: boolean;
	independent: boolean;
	unavailable?: string;
};
export async function qualityPlan(core: Core, name: string, providers: readonly Provider[] = builtins) {
	const project = await projectContext(core);
	const { policy } = project;
	const profile = key(name) && policy.profiles?.[name];
	if (!profile) throw new Error("Unknown quality profile. List configured profiles first.");
	const rules = profile.policy ? (policy.policies?.[profile.policy] ?? {}) : {};
	const gates =
		profile.gates?.length || profile.checks.some((s) => s.coverage || s.capabilities.includes("coverage"))
			? effectiveGates(policy, name)
			: [];
	const packages = new Map<string, Project>([[".", project]]);
	const jobs = new Map<string, Job>();
	const available = providers.map((p) => p.id);
	for (const id of Object.values(policy.providers ?? {}))
		if (!available.includes(id)) throw new Error("Unknown configured provider " + id);
	for (const step of profile.checks) {
		const { provider, packageRoot = ".", file, profile: native, after = [], coverage } = step;
		if (provider && !available.includes(provider)) throw new Error("Unknown provider for " + step.id);
		let target = packages.get(packageRoot);
		if (!target) {
			target = await projectContext(core, packageRoot);
			packages.set(packageRoot, target);
		}
		if (target.project !== project.project || hashQuality(target.policy) !== hashQuality(policy))
			throw new Error("Quality configuration changed.");
		const wanted = [...new Set(step.capabilities.map((c) => (c === "coverage" ? "test" : c)))].sort();
		const wantsCoverage = coverage || step.capabilities.includes("coverage");
		if ((native || file || wantsCoverage) && !wanted.includes("test"))
			throw new Error("Test selection requires test capability.");
		for (const capability of wanted) {
			const testing = capability === "test";
			const request: Selection = {
				provider,
				capabilities: [capability],
				packageRoot,
				file: testing ? file : undefined,
				profile: testing ? native : undefined,
				coverage: testing && !!wantsCoverage,
			};
			const item: Step = { ...step, capabilities: [capability], coverage: request.coverage };
			let job: Job;
			try {
				const plan = await selectPlan(target, request, providers);
				const resolved = {
					...request,
					provider: plan.provider.id,
					capabilities: plan.capabilities.filter((c) => c !== "coverage").sort(),
				};
				const identity = hashQuality([
					project.project,
					resolved.provider,
					resolved.packageRoot,
					resolved.profile,
					resolved.file,
					resolved.capabilities,
					...(plan.tool.native ? [] : [plan.tool.args]),
					after,
				]);
				job = {
					request: resolved,
					native: plan.tool.native,
					provider: resolved.provider,
					identity,
					steps: [item],
					after,
					pending: Boolean(request.profile),
					independent: plan.provider.independentPackages === true,
				};
			} catch (error) {
				if (!(error instanceof Unavailable)) throw error;
				job = {
					request,
					provider,
					identity: hashQuality([request, after]),
					steps: [item],
					after,
					pending: false,
					independent: false,
					unavailable: error.message,
				};
			}
			// Optional coverage cannot invalidate a required test when its LCOV is incomplete.
			const key = job.identity + (step.required === false && testing ? ":optional" : "");
			const previous = jobs.get(key);
			if (previous) {
				previous.steps.push(item);
				if (job.request.coverage) {
					previous.request.coverage = true;
					previous.native = job.native;
				}
			} else jobs.set(key, job);
		}
	}
	const ordered: Job[] = [];
	for (const job of jobs.values()) {
		const matching = ordered.find(
			(other) => other.identity === job.identity && other.request.coverage === job.request.coverage,
		);
		if (matching) matching.steps.push(...job.steps);
		else ordered.push(job);
	}
	if (ordered.length > 32) throw new Error("Profile expands beyond 32 invocations.");
	if (
		(coverageMetrics.some((m) => rules[m] !== undefined && rules[m] !== false && !rules.informational?.includes(m)) ||
			gates.some((g) => g.severity === "blocking")) &&
		!ordered.some((j) => j.request.coverage && j.steps.some((s) => s.required !== false && s.coverage))
	)
		throw new Error("Select coverage on a required check for this policy.");
	const steps = ordered.flatMap((job) => job.steps);
	for (const metric of ["maxSkipped", "maxTodo", "maxWarnings"] as const) {
		if (rules[metric] === undefined) continue;
		const capability = metric === "maxWarnings" ? "lint" : "test";
		if (
			!steps.some(
				(s) => s.capabilities.includes(capability) && (s.required !== false || rules.informational?.includes(metric)),
			)
		)
			throw new Error("Missing applicable " + capability + " check for " + metric);
	}
	for (const job of ordered)
		job.identity = hashQuality([job.identity, job.request.coverage, ...(job.native ? [job.native] : [])]);
	const execution = hashQuality(ordered.map((job) => job.identity));
	return {
		schemaVersion: 1,
		project: project.project,
		name,
		execution,
		jobs: ordered,
		policy: profile.policy,
		gates,
		rules,
		timeoutMs: profile.timeoutMs ?? 3600000,
		maxOutputBytes: profile.maxOutputBytes ?? defaultOutputBytes,
		concurrency: profile.concurrency ?? 1,
	};
}
export type ProfilePlan = Awaited<ReturnType<typeof qualityPlan>>;
export function independent(job: Job, peers: Job[]) {
	const root = job.request.packageRoot;
	return (
		root &&
		root !== "." &&
		job.independent &&
		peers.every((p) => {
			const other = p.request.packageRoot;
			if (!other || other === "." || !p.independent) return false;
			const a = root.toLowerCase() + "/";
			const b = other.toLowerCase() + "/";
			return !a.startsWith(b) && !b.startsWith(a);
		})
	);
}
