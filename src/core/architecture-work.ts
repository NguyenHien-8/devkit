import { EMPTY_WORK_SOURCE, type WorkSource } from "@groma/work-source";
import { DEFAULT_STATUSES } from "../constants/index.ts";
import { watchProjectRecords } from "../file-system/watch-project-records.ts";
import { sortTasks } from "../utils/task-sorting.ts";
import type { Core } from "./devkit.ts";
import { getAcceptanceCriteriaProgressCounts } from "./task-detail.ts";
import { readWorkspaceProjectData } from "./workspace.ts";

export function architectureWorkSource(core: Core): WorkSource {
	return {
		watch(onChange) {
			return { close: watchProjectRecords(core.filesystem, onChange, () => {}) };
		},
		async readItem(taskId) {
			const task = await core.loadTaskById(taskId, { includeCrossBranch: false });
			if (!task) throw new Error("Task not found");
			return {
				id: task.id,
				description: task.description ?? "",
				acceptanceCriteria: (task.acceptanceCriteriaItems ?? []).map((item) => ({
					text: item.text,
					checked: item.checked,
				})),
				definitionOfDone: (task.definitionOfDoneItems ?? []).map((item) => ({
					text: item.text,
					checked: item.checked,
				})),
				implementationPlan: task.implementationPlan ?? "",
				implementationNotes: task.implementationNotes ?? "",
				comments: (task.comments ?? []).map((comment) => ({
					body: comment.body,
					createdAt: comment.createdDate,
					author: comment.author ?? "",
				})),
			};
		},
		async read() {
			const data = await readWorkspaceProjectData(core).catch(() => null);
			if (!data) return EMPTY_WORK_SOURCE.read();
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
		},
	};
}
