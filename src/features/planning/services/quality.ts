import type { Core } from "../../../app/devkit.ts";
import { taskWithDetails } from "../../../infrastructure/markdown/task-body.ts";
import {
	hashQuality,
	type ProfileReport,
	profileStatus,
	type TaskBinding,
} from "../../code-quality/services/application.ts";
import { taskRequirements } from "../../tasks/services/verification.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import { fields, type PlanRecord, pin } from "../domain/records.ts";
import { claimInputs, readPlans } from "./storage.ts";

const prefix = "quality-profile:";
export function selectedQuality(task: Task) {
	const profiles = task.references?.filter((r) => r.startsWith(prefix)) ?? [];
	if (!profiles.length) return;
	const profile = profiles[0]?.slice(prefix.length);
	if (profiles.length !== 1 || !profile) throw new Error("Select exactly one quality-profile:<name> Task reference.");
	return profile;
}
export async function bindQuality(core: Core, task: Task, specs?: PlanRecord[]): Promise<TaskBinding> {
	const link = task.specification;
	const spec = link ? (specs ?? (await readPlans(core.fs, "specification"))).find((s) => pin(s) === link) : undefined;
	if (link && (!spec || spec.archived)) throw new Error("Resolve the Task specification before checking quality.");
	const requirements = spec && [
		spec.title,
		link,
		spec.parent,
		spec.description,
		...fields.specification.map((k) => spec[k]),
		spec.references,
	];
	const basis = hashQuality([taskRequirements(task), requirements]);
	const record = spec ? await claimInputs(core.fs, spec) : undefined;
	return {
		async validate() {
			const current = await core.fs.loadTask(task.id);
			if (!current || current.id !== task.id || (await bindQuality(core, current)).basis !== basis)
				throw new Error("Task requirements changed during quality verification.");
		},
		id: task.id,
		specification: spec?.id,
		specRevision: record && hashQuality([record.content, spec?.claims]),
		claim:
			specs && record && spec?.claims.length
				? { file: record.file, previous: hashQuality([record.content, spec.claims.slice(0, -1)]) }
				: undefined,
		basis,
		criteria: taskWithDetails(task).acceptanceCriteriaItems?.map((item) => item.index) ?? [],
	};
}
export function qualitySummary(report: ProfileReport) {
	const references = report.checks
		.filter((c) => c.gates.some((g) => g.required))
		.flatMap((c) => (c.reference ? [c.reference] : []));
	return {
		profile: report.profile,
		historical: report.historical,
		verdict: report.verdict,
		remaining: report.remaining,
		references,
		coverage: report.checks.flatMap((c) =>
			c.coverageGates && c.gates.some((g) => g.required)
				? [
						{
							snapshot: c.snapshot,
							report: c.coverageGates.id,
							policy: c.coverageGates.policy,
							revision: c.coverageGates.revision,
							baseline: c.coverageGates.baseline,
							verdict: c.coverageGates.verdict,
							limitations: c.coverageGates.limitations,
						},
					]
				: [],
		),
		evaluation: report.requiredEvaluation,
		portable: report.checks.filter((c) => c.gates.some((g) => g.required)).every((c) => c.portable),
	};
}
export async function taskQuality(
	core: Core,
	task: Task,
	specs?: PlanRecord[],
	session?: object,
	signal?: AbortSignal,
	pins?: string,
) {
	try {
		const profile = selectedQuality(task);
		if (!profile) return;
		return qualitySummary(
			await profileStatus(core, profile, {
				task: { ...(await bindQuality(core, task, specs)), pins },
				session,
				signal,
			}),
		);
	} catch {
		signal?.throwIfAborted();
		return {
			profile: "unresolved",
			historical: false,
			verdict: "blocked",
			remaining: ["Check Task profile, requirements and private evidence."],
			references: [],
			evaluation: undefined,
			portable: false,
		};
	}
}
