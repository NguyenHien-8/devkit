import type { Milestone } from "../types/milestones.ts";
/** The entry of `project_milestones` for a link. `treePathInOwner` is the project's `treePath` in this workspace. */
export function formatMilestoneLink(
	treePathInOwner: string,
	{ id, creationKey }: Pick<Milestone, "id" | "creationKey">,
): string {
	const reference = `${treePathInOwner}::${id}`;
	return creationKey ? `${reference}#${creationKey}` : reference;
}
