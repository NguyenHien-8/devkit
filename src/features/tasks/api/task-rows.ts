import { CommentsManager, extractStructuredSection } from "../../../infrastructure/markdown/structured-sections.ts";
import { firstSummaryLine } from "../../overview/domain/overview.ts";
import type { DuplicateGroup } from "../../records/domain/duplicate-detection.ts";
import type { StatisticsSnapshot } from "../../statistics/domain/statistics-model.ts";
import { hasUncheckedItems } from "../domain/task-completion.ts";
import { getAcceptanceCriteriaProgressCounts, type TaskListItem } from "../domain/task-detail.ts";
import { newestOpenQuestion } from "../domain/task-questions.ts";
import type { Task } from "../types/tasks.ts";

/** Send display fields only. GET /api/task/:id owns the full record, including its body and path. */
export function taskRow(task: Task & Partial<TaskListItem>) {
	const open = newestOpenQuestion(task);
	const body = task.bodyDeferred && task.rawContent;
	const comments = body ? CommentsManager.parseAllComments(body) : task.comments;
	const summary = body ? extractStructuredSection(body, "finalSummary") : task.finalSummary;
	return {
		id: task.id,
		title: task.title,
		status: task.status,
		assignee: task.assignee,
		createdDate: task.createdDate,
		updatedDate: task.updatedDate,
		dueDate: task.dueDate,
		labels: task.labels,
		milestone: task.milestone,
		dependencies: task.dependencies,
		parentTaskId: task.parentTaskId,
		parentTaskTitle: task.parentTaskTitle,
		subtasks: task.subtasks,
		priority: task.priority,
		type: task.type,
		ordinal: task.ordinal,
		branch: task.branch,
		source: task.source,
		isReady: task.isReady,
		isBlocked: task.isBlocked,
		flow: task.flow,
		rowSummary: {
			commentCount: comments?.length ?? 0,
			acceptance: getAcceptanceCriteriaProgressCounts(task),
			hasUncheckedItems: hasUncheckedItems(task),
			openQuestion: open && {
				question: { index: open.question.index, createdDate: open.question.createdDate, body: open.question.body },
				more: open.more,
			},
			completionLine: firstSummaryLine(summary) || undefined,
		},
	} satisfies Task & Partial<TaskListItem>;
}

/** Statistics name a few tasks in their recent-activity and project-health lists. */
export function statisticsWithTaskRows(snapshot: StatisticsSnapshot) {
	const { recentActivity, projectHealth } = snapshot;
	return {
		...snapshot,
		recentActivity: { created: recentActivity.created.map(taskRow), updated: recentActivity.updated.map(taskRow) },
		projectHealth: {
			...projectHealth,
			staleTasks: projectHealth.staleTasks.map(taskRow),
			blockedTasks: projectHealth.blockedTasks.map(taskRow),
		},
	};
}

/** A duplicate-ID group lists every task that claims the same ID. */
export function duplicateGroupRows(groups: DuplicateGroup[]) {
	return groups.map((group) => ({ ...group, tasks: group.tasks.map(taskRow) }));
}
