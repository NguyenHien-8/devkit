import { trimmedValues } from "../../../../shared/text.ts";
import { needsFeedback } from "./task-questions.ts";
/**
 * Task search: the single owner of the searchable-text builder, the Fuse configuration, and the
 * task filter predicates. Every surface that searches or filters tasks (the CLI, the TUI views,
 * the web API, and the cross-branch SearchService) goes through this module so
 * the same query and the same filters mean the same thing everywhere.
 *
 * Callers still decide which corpus to search: the local working copy or the cross-branch store.
 */

import Fuse, { type IFuseOptions } from "fuse.js";
import { taskWithDetails } from "../../../infrastructure/markdown/task-body.ts";
import { labelsToLower } from "../../../shared/label-filter.ts";
import { normalizeStatusSet, statusMatchesSet } from "../../../shared/status-filter.ts";
import type { LabelMatchMode } from "../../../shared/types/index.ts";
import {
	createMilestoneFilterMatcher,
	createMilestoneFilterValueResolver,
	type MilestoneFilterValueResolver,
	NO_MILESTONE_FILTER_VALUE,
} from "../../milestones/domain/milestone-filter.ts";
import { normalizePriorityValue } from "../../settings/domain/priority-config.ts";
import type { Task } from "../types/tasks.ts";
import { matchesModifiedFileFilters, normalizeModifiedFileFilters } from "./modified-files.ts";
import { taskIdsEqual } from "./task-id.ts";
import { createTaskIdSearchVariants } from "./task-id-search.ts";
import { matchesTaskTypeFilter } from "./task-type-config.ts";

/** The task fields the shared Fuse configuration indexes. */
export interface TaskSearchFields {
	title: string;
	bodyText: string;
	id: string;
	idVariants: string[];
	dependencyIds: string[];
	modifiedFiles: string[];
}

export interface TaskFilterOptions {
	needsFeedback?: boolean;
	query?: string;
	status?: string | string[];
	excludeStatus?: string | string[];
	type?: string | string[];
	priority?: string | string[];
	assignee?: string | string[];
	unassigned?: boolean;
	labels?: string | string[];
	labelMatch?: LabelMatchMode;
	modifiedFiles?: string | string[];
	parentTaskId?: string;
	milestone?: string;
	specification?: string;
	resolveMilestoneLabel?: (milestone: string) => string;
}

export interface TaskSearchIndex {
	search(options: TaskFilterOptions): Task[];
}

/**
 * Build the searchable text for one task. Labels and assignees are part of the searchable text on
 * every surface, so `--search backend` finds a task labelled `backend` from the CLI and the web API alike.
 */
export function buildTaskSearchBodyText(record: Task): string {
	const task = taskWithDetails(record);
	const parts: string[] = [];
	if (task.specification) parts.push(task.specification);
	if (task.description) parts.push(task.description);
	if (Array.isArray(task.acceptanceCriteriaItems) && task.acceptanceCriteriaItems.length > 0) {
		const lines = [...task.acceptanceCriteriaItems]
			.sort((a, b) => a.index - b.index)
			.map((criterion) => `- [${criterion.checked ? "x" : " "}] ${criterion.text}`);
		parts.push(lines.join("\n"));
	}
	if (task.implementationPlan) parts.push(task.implementationPlan);
	if (task.implementationNotes) parts.push(task.implementationNotes);
	if (Array.isArray(task.comments) && task.comments.length > 0) {
		parts.push(task.comments.map((comment) => comment.body).join("\n\n"));
	}
	for (const question of task.questions ?? []) {
		parts.push(question.body);
		for (const answer of question.answers) parts.push(answer.body);
	}
	if (task.labels?.length) parts.push(task.labels.join("\n"));
	if (task.assignee?.length) parts.push(task.assignee.join("\n"));
	if (task.modifiedFiles?.length) parts.push(task.modifiedFiles.join("\n"));

	return parts.join("\n\n");
}

/** Build every field the shared Fuse configuration indexes, so keys and content cannot drift. */
export function buildTaskSearchFields(task: Task): TaskSearchFields {
	return {
		title: task.title,
		bodyText: buildTaskSearchBodyText(task),
		id: task.id,
		idVariants: createTaskIdSearchVariants(task.id),
		dependencyIds: (task.dependencies ?? []).flatMap((dependency) => createTaskIdSearchVariants(dependency)),
		modifiedFiles: task.modifiedFiles ?? [],
	};
}

/** The shared fuzzy-match configuration. Consumers add `includeMatches` when they need highlights. */
export const TASK_SEARCH_FUSE_OPTIONS: IFuseOptions<TaskSearchFields> = {
	includeScore: true,
	threshold: 0.35,
	ignoreLocation: true,
	// Keep single-character task ID searches available after Fuse 7.5 fixes exact-match filtering.
	minMatchCharLength: 1,
	keys: [
		{ name: "title", weight: 0.35 },
		{ name: "bodyText", weight: 0.3 },
		{ name: "id", weight: 0.2 },
		{ name: "idVariants", weight: 0.1 },
		{ name: "dependencyIds", weight: 0.05 },
		{ name: "modifiedFiles", weight: 0.15 },
	],
};

function toList(value: string | string[] | undefined): string[] {
	return value ? trimmedValues(Array.isArray(value) ? value : [value]) : [];
}

function toLowerList(value: string | string[] | undefined): string[] {
	return toList(value).map((item) => item.toLowerCase());
}

/**
 * Build the shared task predicate. `corpus` is the full task list the milestone matcher compares
 * against, so a milestone filter resolves the same way no matter which tasks survive other filters.
 */
export function createTaskFilterMatcher(options: TaskFilterOptions, corpus: Task[] = []): (task: Task) => boolean {
	const checks: Array<(task: Task) => boolean> = [];

	if (options.needsFeedback) checks.push(needsFeedback);

	const wantedStatuses = normalizeStatusSet(options.status);
	if (wantedStatuses.size > 0) {
		checks.push((task) => statusMatchesSet(wantedStatuses, task.status));
	}

	const excludedStatuses = normalizeStatusSet(options.excludeStatus);
	if (excludedStatuses.size > 0) {
		checks.push((task) => !statusMatchesSet(excludedStatuses, task.status));
	}

	if (options.type) {
		const types = options.type;
		checks.push((task) => matchesTaskTypeFilter(task.type, types));
	}

	const priorities = new Set(
		toList(options.priority)
			.map((priority) => normalizePriorityValue(priority))
			.filter((priority): priority is string => Boolean(priority)),
	);
	if (priorities.size > 0) {
		checks.push((task) => {
			const priority = normalizePriorityValue(task.priority);
			return Boolean(priority) && priorities.has(priority as string);
		});
	}

	const assignees = new Set(toLowerList(options.assignee));
	if (assignees.size > 0) {
		checks.push((task) => (task.assignee ?? []).some((value) => assignees.has(value.trim().toLowerCase())));
	}

	if (options.unassigned) {
		checks.push((task) => !(task.assignee ?? []).some((value) => value.trim().length > 0));
	}

	const requiredLabels = labelsToLower(toList(options.labels));
	if (requiredLabels.length > 0) {
		const matchAll = options.labelMatch === "all";
		checks.push((task) => {
			const taskLabels = new Set(labelsToLower(task.labels ?? []));
			if (taskLabels.size === 0) return false;
			return matchAll
				? requiredLabels.every((label) => taskLabels.has(label))
				: requiredLabels.some((label) => taskLabels.has(label));
		});
	}

	const modifiedFiles = normalizeModifiedFileFilters(options.modifiedFiles);
	if (modifiedFiles) {
		checks.push((task) => matchesModifiedFileFilters(task.modifiedFiles, modifiedFiles));
	}

	if (options.parentTaskId) {
		const parentFilter = options.parentTaskId;
		checks.push((task) => Boolean(task.parentTaskId) && taskIdsEqual(parentFilter, task.parentTaskId as string));
	}

	const spec = options.specification?.trim().toLowerCase();
	if (spec) checks.push((t) => t.specification === spec || !!t.specification?.startsWith(`.::${spec}#`));
	const milestone = options.milestone?.trim().toLowerCase();
	if (milestone) {
		const resolveLabel = options.resolveMilestoneLabel;
		if (milestone === NO_MILESTONE_FILTER_VALUE) {
			checks.push((task) => !task.milestone?.trim());
		} else if (!resolveLabel || "resolveId" in resolveLabel) {
			// A full resolver knows the configured milestones, so it can match ids and closest titles.
			const matchesMilestone = createMilestoneFilterMatcher(
				options.milestone as string,
				corpus.map((task) => task.milestone ?? ""),
				(resolveLabel as MilestoneFilterValueResolver | undefined) ?? createMilestoneFilterValueResolver([]),
			);
			checks.push((task) => matchesMilestone(task.milestone ?? ""));
		} else {
			// A plain label lookup only supports exact, case-insensitive title comparison.
			checks.push(
				(task) =>
					Boolean(task.milestone) &&
					resolveLabel(task.milestone as string)
						.trim()
						.toLowerCase() === milestone,
			);
		}
	}

	return (task) => checks.every((check) => check(task));
}

/**
 * Create an in-memory search index for tasks. Useful when the corpus is already loaded and the
 * caller wants to run several queries over it without rebuilding the index each time.
 */
export function createTaskSearchIndex(tasks: Task[]): TaskSearchIndex {
	// Opening a board or task list prepares the search control. Only a text query needs the bodies.
	let fuse: Fuse<TaskSearchFields & { task: Task }> | undefined;
	return {
		search(options: TaskFilterOptions): Task[] {
			const matches = createTaskFilterMatcher(options, tasks);
			const query = options.query?.trim();
			if (!query) return tasks.filter(matches);

			fuse ??= new Fuse(
				tasks.map((task) => ({ ...buildTaskSearchFields(task), task })),
				TASK_SEARCH_FUSE_OPTIONS,
			);
			return fuse
				.search(query)
				.map((result) => result.item.task)
				.filter(matches);
		},
	};
}

export function applyTaskFilters(tasks: Task[], options: TaskFilterOptions, index?: TaskSearchIndex): Task[] {
	if (options.query?.trim()) {
		return (index ?? createTaskSearchIndex(tasks)).search(options);
	}
	const matches = createTaskFilterMatcher(options, tasks);
	return tasks.filter(matches);
}
