import { mergeSupergraphSnapshots } from "@devkit/work-source";
import { DEFAULT_STATUSES } from "../../../shared/constants/index.ts";
import type { BrowserSnapshot } from "../../export/web/lib/browser-snapshot.ts";
import type { DevKitConfig } from "../../settings/types/settings.ts";
import { getAcceptanceCriteriaProgressCounts } from "../../tasks/domain/task-detail.ts";
import { sortTasks } from "../../tasks/domain/task-sorting.ts";
import type { Task } from "../../tasks/types/tasks.ts";
export function publishedArchitectureWork(publication: BrowserSnapshot) {
	const root = architectureSnapshot({ config: publication.config, tasks: publication.tasks ?? [] });
	const members = publication.workspace?.projects.filter((project) => project.snapshot.architectureMap) ?? [];
	if (!members.length) return root;
	return mergeSupergraphSnapshots([
		{ key: "root", snapshot: root },
		...members.map(({ id, snapshot }) => ({
			key: id,
			snapshot: architectureSnapshot({ config: snapshot.config, tasks: snapshot.tasks ?? [] }),
		})),
	]).snapshot;
}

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
