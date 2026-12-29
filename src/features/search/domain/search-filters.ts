import { DEFAULT_STATUSES } from "../../../shared/constants/index.ts";
import { RecordRefusedError } from "../../../shared/entity-id.ts";
import { parseDelimitedStringList } from "../../../shared/list-values.ts";
import { readPositiveIntegerOption } from "../../../shared/list-window.ts";
import { formatValidStatuses } from "../../../shared/status.ts";
import { resolveConfiguredStatuses } from "../../../shared/status-filter.ts";
import { canonicalPriority } from "../../settings/domain/priority-config.ts";
import type { DevKitConfig } from "../../settings/types/settings.ts";
import { formatValidTaskTypeValues, resolveTaskTypeValues } from "../../tasks/domain/task-type-config.ts";
import type { SearchResultType } from "../types/search.ts";

function refuse(message: string): never {
	throw new RecordRefusedError(message);
}

export function singlePriority(input: string | string[], config: DevKitConfig | null) {
	if (Array.isArray(input) && input.length > 1) refuse("Use --priority only once.");
	return canonicalPriority(String(input), config);
}

export function configuredWorkflowStatuses(config?: DevKitConfig | null): string[] {
	return config?.statuses && config.statuses.length > 0 ? config.statuses : [...DEFAULT_STATUSES];
}

/** The allowed statuses `values` name, in their configured spelling. */
function canonicalStatusFilter(allowedStatuses: string[], values: string[], optionName: string): string[] {
	const { values: canonicalStatuses, invalid, validStatuses } = resolveConfiguredStatuses(values, allowedStatuses);
	return checkedFilter(
		optionName,
		canonicalStatuses,
		invalid,
		() => `statuses are: ${formatValidStatuses(validStatuses)}`,
	);
}

/**
 * Checks the two status filters that `task list` and `search` share. They can name the statuses of the project, or at a
 * workspace root the `workspaceStatuses` (`readWorkspaceStatuses` in superproject-queries.ts).
 */
export function parseStatusFilters(
	options: Pick<SearchCommandOptions, "status" | "excludeStatus">,
	config: DevKitConfig | null,
	workspaceStatuses?: string[],
): Pick<SearchQuery["filters"], "status" | "excludeStatus"> {
	const filters: Pick<SearchQuery["filters"], "status" | "excludeStatus"> = {};
	const allowedStatuses = workspaceStatuses ?? configuredWorkflowStatuses(config);
	const statuses = parseDelimitedStringList(options.status) ?? [];
	if (statuses.length > 0) filters.status = canonicalStatusFilter(allowedStatuses, statuses, "status");
	const excludeStatuses = parseDelimitedStringList(options.excludeStatus) ?? [];
	if (excludeStatuses.length > 0) {
		filters.excludeStatus = canonicalStatusFilter(allowedStatuses, excludeStatuses, "exclude-status");
	}
	return filters;
}

/** The configured task types `values` name, in their configured spelling. */
export function canonicalTaskTypes(config: DevKitConfig | null, values: string[], optionName: string): string[] {
	const { values: canonicalTypes, invalid } = resolveTaskTypeValues(values, config);
	return checkedFilter(optionName, canonicalTypes, invalid, () => `types are: ${formatValidTaskTypeValues(config)}`);
}

export interface SearchCommandOptions {
	type?: string | string[];
	taskType?: string | string[];
	status?: string | string[];
	excludeStatus?: string | string[];
	priority?: string | string[];
	assignee?: string | string[];
	labels?: string | string[];
	modifiedFile?: string | string[];
	limit?: string | number;
}

/**
 * The record types a search covers. These checks do not depend on a project, so a workspace makes them
 * once. Unsupported `--type` values are skipped with a warning.
 */
export function parseSearchTypes(options: SearchCommandOptions): SearchResultType[] {
	const allowedTypes: SearchResultType[] = ["task", "document", "decision"];
	const rawTypes = parseDelimitedStringList(options.type);
	const hasTaskTypeFilter = Boolean(parseDelimitedStringList(options.taskType)?.length);
	const hasAssigneeFilter = Boolean(parseDelimitedStringList(options.assignee)?.length);
	const hasModifiedFileFilter = Boolean(parseDelimitedStringList(options.modifiedFile)?.length);
	const hasLabelFilter = Boolean(parseDelimitedStringList(options.labels)?.length);
	const types: SearchResultType[] = rawTypes
		? rawTypes
				.map((value) => value.toLowerCase())
				.filter((value): value is SearchResultType => {
					if (!allowedTypes.includes(value as SearchResultType)) {
						console.warn(`Ignoring unsupported type '${value}'. Supported: task, document, decision`);
						return false;
					}
					return true;
				})
		: hasTaskTypeFilter || hasAssigneeFilter || hasModifiedFileFilter
			? ["task"]
			: hasLabelFilter
				? ["task", "document"]
				: allowedTypes;
	if (rawTypes && !types.includes("task")) {
		if (hasTaskTypeFilter) refuse("--task-type filters task results. Include --type task or omit --type.");
		if (hasAssigneeFilter) refuse("--assignee filters task results. Include --type task or omit --type.");
		if (hasLabelFilter && !types.includes("document")) {
			refuse("--labels filters task and document results. Include --type task or --type document, or omit --type.");
		}
	}
	return types;
}

export interface SearchQuery {
	types: SearchResultType[];
	filters: {
		status?: string[];
		excludeStatus?: string[];
		type?: string[];
		priority?: string;
		assignee?: string[];
		labels?: string[];
		labelMatch?: "all";
		modifiedFiles?: string[];
	};
	limit?: number;
}

/**
 * Checks the `search` filters against this project's configuration, in the order the command reports them.
 * `workspaceStatuses` is for a workspace root: see `parseStatusFilters`.
 */
export function searchQueryForConfig(
	options: SearchCommandOptions,
	config: DevKitConfig | null,
	types: SearchResultType[],
	workspaceStatuses?: string[],
): SearchQuery {
	const filters: SearchQuery["filters"] = parseStatusFilters(options, config, workspaceStatuses);
	const taskTypes = parseDelimitedStringList(options.taskType) ?? [];
	if (taskTypes.length > 0) filters.type = canonicalTaskTypes(config, taskTypes, "task-type");
	if (options.priority?.length) filters.priority = singlePriority(options.priority, config);
	const assignees = parseDelimitedStringList(options.assignee) ?? [];
	if (assignees.length > 0) filters.assignee = assignees;
	const labels = parseDelimitedStringList(options.labels) ?? [];
	if (labels.length > 0) {
		// `--labels` is documented as requiring every listed label.
		filters.labels = labels;
		filters.labelMatch = "all";
	}
	const modifiedFiles = parseDelimitedStringList(options.modifiedFile);
	if (modifiedFiles?.length) filters.modifiedFiles = modifiedFiles;
	const limit =
		options.limit === undefined
			? undefined
			: readPositiveIntegerOption(options.limit, "--limit", "devkit search --help");
	return { types, filters, limit };
}

/**
 * The `search` filters of the browser. Its search dialog searches while a person types, and in a workspace it asks
 * every project. So a status can be unfinished, such as "don", or missing in a project. Such a status is not refused,
 * it finds nothing. All other filters are checked as in the command.
 */
export function searchQueryForBrowser(
	{ status, ...checkedOptions }: SearchCommandOptions,
	config: DevKitConfig | null,
	types: SearchResultType[],
): SearchQuery {
	const query = searchQueryForConfig(checkedOptions, config, types);
	const statuses = parseDelimitedStringList(status) ?? [];
	if (statuses.length > 0) query.filters.status = statuses;
	return query;
}

function checkedFilter(name: string, values: string[], invalid: string[], valid: () => string): string[] {
	if (invalid.length) refuse(`Invalid ${name}: ${invalid.join(", ")}. Valid ${valid()}`);
	return values;
}
