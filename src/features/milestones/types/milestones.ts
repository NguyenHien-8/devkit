import type { Task } from "../../tasks/types/tasks.ts";
export interface MilestoneBucket {
	key: string;
	label: string;
	milestone?: string;
	isNoMilestone: boolean;
	isCompleted: boolean;
	tasks: Task[];
	statusCounts: Record<string, number>;
	total: number;
	doneCount: number;
	progress: number;
}

export interface MilestoneSummary {
	milestones: string[];
	buckets: MilestoneBucket[];
}

export interface Milestone {
	id: string;
	/** Independent of the reusable number. Older milestone files have no key. */
	creationKey?: string;
	revision?: string;
	roadmap?: string;
	outcome?: string;
	releaseGoal?: string;
	title: string;
	dueDate?: string;
	/**
	 * Only for a milestone of a workspace: the project milestones it is linked to, such as `web::m-1#<creation_key>`. Use the
	 * functions of src/features/milestones/domain/milestone-links.ts to write and read these entries.
	 */
	projectMilestones?: string[];
	description: string;
	readonly rawContent: string; // Raw markdown content without frontmatter
}
