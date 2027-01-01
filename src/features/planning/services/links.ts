import type { FileSystem } from "../../../infrastructure/storage/operations.ts";
import type { Milestone } from "../../milestones/types/milestones.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import { optionalText, pin, select } from "../domain/records.ts";
import { readPlans } from "./storage.ts";

export type Outcome = Pick<Milestone, "roadmap" | "outcome" | "releaseGoal">;
export async function resolveRoadmap(fs: FileSystem, value: string) {
	const parent = select(await readPlans(fs, "roadmap"), value, "roadmap");
	if (parent.archived) throw new Error("Restore the roadmap first.");
	return pin(parent);
}
export async function resolveOutcome(fs: FileSystem, input: Outcome): Promise<Outcome> {
	return {
		roadmap: input.roadmap === undefined ? undefined : await resolveRoadmap(fs, input.roadmap),
		outcome: optionalText(input.outcome, "outcome"),
		releaseGoal: optionalText(input.releaseGoal, "release goal"),
	};
}

// Called under the allocation/graph lock. Keep the existing milestone index usable by
// every board and workspace. No spec edit may silently change a task's assignment.
export async function assignSpecification(
	fs: FileSystem,
	task: Task,
	selector: string | null | undefined,
	explicitMilestone: boolean,
) {
	if (selector === null) {
		delete task.specification;
		return;
	}
	if (selector === undefined && !task.specification) return;
	const spec = select(await readPlans(fs, "specification"), selector ?? task.specification ?? "", "specification");
	if (spec.archived) throw new Error("Restore the specification or unlink the task first.");
	if (spec.parent) {
		const parent = select(await fs.listMilestones(true), spec.parent, "active milestone");
		if ((explicitMilestone || task.milestone) && task.milestone !== parent.id)
			throw new Error(`Conflicting milestone. Use ${parent.id} or unlink the specification.`);
		task.milestone = parent.id;
	}
	task.specification = pin(spec);
}

export async function checkMilestoneDeletion(fs: FileSystem, row: Milestone) {
	if (row.creationKey && (await readPlans(fs, "specification")).some((spec) => spec.parent === pin(row)))
		throw new Error("Unlink the milestone from its specifications before deletion.");
}
