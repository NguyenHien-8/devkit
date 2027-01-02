import type { Core } from "../../../app/devkit.ts";
import { assessCoverage } from "../domain/coverage-gates.ts";
import { renderCoverage } from "../domain/coverage-render.ts";
import { effectiveGates } from "../domain/policy.ts";
import { resolveHistory } from "./analyze-history.ts";
import { hashQuality } from "./evidence-store.ts";
import { inspectStored } from "./orchestrate.ts";
import { qualityPlan } from "./plan.ts";
import { projectContext } from "./project.ts";
export async function nativeReport(
	core: Core,
	query: Parameters<typeof resolveHistory>[1],
	selected: string | undefined,
	format: string,
	signal: AbortSignal,
) {
	const project = await projectContext(core);
	const { policy } = project;
	const history = await resolveHistory(
		core,
		{ ...query, history: query.baseRevision ? "patch" : "compare", ancestorOnly: true },
		signal,
	);
	const { current } = history;
	const profile = selected ?? (current.profile && policy.profiles?.[current.profile] ? current.profile : undefined);
	const gates = effectiveGates(policy, profile);
	const name = profile ? policy.profiles?.[profile]?.policy : undefined;
	const rules = name ? (policy.policies?.[name] ?? {}) : {};
	let verified = false;
	if (query.reference && current.trust === "verified-run" && profile && profile === current.profile) {
		const stored = await inspectStored(core, query.reference).catch(() => undefined);
		const plan =
			stored?.reusable && stored.snapshot === current.id
				? await qualityPlan(core, profile).catch(() => undefined)
				: undefined;
		verified = !!plan?.jobs.some((j) => j.identity === stored?.identity && j.request.coverage && !j.unavailable);
	}
	const after = await projectContext(core);
	if (after.project !== project.project || hashQuality(after.policy) !== hashQuality(policy))
		throw Error("Quality configuration changed.");
	signal.throwIfAborted();
	const result = assessCoverage({ ...history, profile, verified, rules, gates, policy: name, details: query.details });
	return { text: renderCoverage(result, format, current.report.lcov), blocked: result.verdict === "blocked" };
}
