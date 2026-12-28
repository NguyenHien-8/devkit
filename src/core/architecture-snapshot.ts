import { DEFAULT_STATUSES } from "../constants/index.ts";
import type { DevKitConfig, Task } from "../types/index.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import { getAcceptanceCriteriaProgressCounts } from "./task-detail.ts";
export function architectureSnapshot(data: { config: DevKitConfig; tasks: Task[] }) {
	const statuses = data.config.statuses?.length ? data.config.statuses : [...DEFAULT_STATUSES];
	const defaultStatus = data.config.defaultStatus || statuses[0] || "To Do";
	const items = sortTasks(data.tasks, undefined, data.config.priorities).map((task) => {
		const progress = getAcceptanceCriteriaProgressCounts(task);
		return {
			id: task.id,
			title: task.title,
			status: task.status,
			assignees: task.assignee ?? [],
			references: task.references ?? [],
			modifiedFiles: task.modifiedFiles ?? [],
			acceptanceCriteriaCompleted: progress?.checked ?? 0,
			acceptanceCriteriaCount: progress?.total ?? 0,
			updatedAt: task.updatedDate ?? task.createdDate ?? "",
		};
	});
	return { statuses, defaultStatus, items };
}
