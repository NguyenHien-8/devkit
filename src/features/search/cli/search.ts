import type { Command } from "commander";
import { addHelpSchema, priorityType, statusType, taskType } from "../../../app/cli/help-schema.ts";
import { printJson, searchJson, toSearchResultJson } from "../../../app/cli/json-output.ts";
import { formatSearchResultRow } from "../../../app/cli/list-row-plain-text.ts";
import { createMultiValueAccumulator, resolveListOutput } from "../../../app/cli/options.ts";
import { openSelectedRecords, requireProjectRoot, requireRuntimeCwd } from "../../../app/cli/project.ts";
import { reportRefusal } from "../../../app/cli/report-refusal.ts";
import { Core } from "../../../app/index.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { addListWindowOptions, printListWindow, selectListWindow } from "../../../shared/list-window.ts";
import { listPlans } from "../../planning/services/planning.ts";
import { parseSearchQuery, parseSearchTypes, runSearchQuery } from "../../records/services/project-list-queries.ts";
import { hasAnyPrefix } from "../../settings/domain/prefix-config.ts";
import { printTaskIntegrityWarnings } from "../../tasks/cli/task.ts";
import { loadSearchListItems } from "../../tasks/domain/task-detail.ts";
import { runSuperprojectSearch } from "../../workspaces/cli/subproject-read.ts";
import type { SearchPriorityFilter, SearchResult, SearchResultType, TaskSearchResult } from "../types/search.ts";
export function registerSearchCommands(program: Command) {
	const searchCommand = addHelpSchema(program.command("search [query]"), {
		arguments: [{ name: "query", description: "Fuzzy search text across tasks, documents, and decisions" }],
		options: [
			{
				flag: "--type",
				description: "limit results to type: task, document, decision (repeatable or comma-separated)",
			},
			{ flag: "--task-type", description: () => `filter task results by task type: ${taskType({ multiple: true })}` },
			{ flag: "--status", description: () => `filter task results by status: ${statusType({ multiple: true })}` },
			{
				flag: "--exclude-status",
				description: () => `exclude task results by status: ${statusType({ multiple: true })}`,
			},
			{ flag: "--priority", description: () => `filter task results by priority: ${priorityType()}` },
		],
		examples: [
			'devkit search "auth"',
			'devkit search "auth" --json',
			'devkit search "api" --type task --status "{{STATUS_ACTIVE}}"',
			'devkit search "auth" -a @sara -l backend',
			'devkit search "crash" --task-type {{TASK_TYPE:1}}',
			"devkit search --modified-file src/app/cli.ts",
			'devkit search "auth" --max-count 20 --skip 20',
		],
	})
		.description("search tasks, documents, and decisions using the shared index")
		.option(
			"--type <type>",
			"limit results to type (task, document, decision, or one owner-local roadmap or specification)",
			createMultiValueAccumulator(),
		)
		.option(
			"--task-type <type>",
			"filter task results by configured task type (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option(
			"--status <status>",
			"filter task results by status (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option(
			"--exclude-status <status>",
			"exclude task results by status (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option(
			"--priority <priority>",
			"filter task results by priority (configured priorities) (one value)",
			createMultiValueAccumulator(),
		)
		.option(
			"-a, --assignee <assignee>",
			"filter task results by @name (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"-l, --labels <labels>",
			"filter task and document results requiring every listed label (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--modified-file <path>",
			"filter task results by modified file path substring",
			createMultiValueAccumulator(),
		)
		.option("--limit <number>", "limit total results returned");
	addListWindowOptions(searchCommand)
		.option("--plain", "print plain text output instead of interactive UI")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (query: string | undefined, options) => {
			const listOutput = await resolveListOutput(options, searchCommand);
			if (!listOutput) return;
			const kind = options.type?.[0];
			if (kind === "roadmap" || kind === "specification") {
				if (
					options.type.length !== 1 ||
					Object.keys(options).some((key) => !["type", "plain", "json", "maxCount", "count", "skip"].includes(key))
				)
					throw new Error("Search one planning type with text and paging options.");
				const rows = await listPlans(await openSelectedRecords(), kind, { query });
				const { outputMode, listWindow } = listOutput;
				if (outputMode === "json") {
					const page = selectListWindow(rows, listWindow);
					printJson(
						searchJson(
							page.items.map(({ id, title, revision }) => ({ type: kind, data: { id, title, revision } })),
							page,
						),
					);
				} else
					printListWindow(rows, listWindow, (items) => {
						for (const row of items) console.log(`${row.id} - ${row.title}`);
					});
				return;
			}
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectSearch(initialContext.root, query, options, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			// A workspace root runs the same checks and search in each of its projects (src/features/workspaces/services/superproject-queries.ts).
			const searchQuery = await reportRefusal(async () => parseSearchQuery(core, options, parseSearchTypes(options)));
			if (!searchQuery) return;
			const { types, filters } = searchQuery;

			if (types.includes("task") && (await printTaskIntegrityWarnings(core)) && outputMode === "json") return;
			const searchResults = await runSearchQuery(core, query, searchQuery);
			if (outputMode !== "interactive" || !types.includes("task")) {
				const printed = searchResultsInPrintedOrder(searchResults, outputMode === "json" ? "json" : "plain");
				if (outputMode !== "json") {
					printListWindow(printed, listWindow, printSearchResults);
					return;
				}
				const page = selectListWindow(printed, listWindow);
				const pageResults = await loadSearchListItems(core, page.items);
				const entries = pageResults.map((result) => toSearchResultJson(result, cwd, core.fs.docsDir));
				printJson(searchJson(entries, page));
				return;
			}

			const cleanup = () => core.disposeContentStore();

			const taskResults = searchResults.filter(isTaskSearchResult);
			const searchResultTasks = taskResults.map((result) => result.task);

			const allTasks = (await core.queryTasks({ refreshCrossBranch: false })).filter(
				(task) => task.id && task.id.trim() !== "" && hasAnyPrefix(task.id),
			);

			// If no tasks exist at all, show plain text results
			if (allTasks.length === 0) {
				printSearchResults(searchResultsInPrintedOrder(searchResults, "plain"));
				cleanup();
				return;
			}

			// Only filters the interactive view cannot edit may narrow the set it loads. Modified-file
			// and assignee filters have no in-view control, so the view would never be able to widen
			// past them. Project does have one, and it is applied below as a view filter, so prefiltering
			// here would leave clearing it in the picker unable to reveal anything it had excluded.
			const requiresPrefilteredTaskSet = Boolean(filters.modifiedFiles || filters.assignee);
			const interactiveTasks = requiresPrefilteredTaskSet ? searchResultTasks : allTasks;
			if (interactiveTasks.length === 0) {
				printSearchResults(searchResultsInPrintedOrder(searchResults, "plain"));
				cleanup();
				return;
			}

			// Use the first search result as the selected task, or first available task if no results
			const firstTask = searchResultTasks[0] || interactiveTasks[0];
			const priorityFilter = filters.priority ? filters.priority : undefined;
			const statusFilter = filters.status;
			const { runUnifiedView } = await import("../../../app/tui/unified-view.ts");

			await runUnifiedView({
				core,
				initialView: "task-list",
				selectedTask: firstTask,
				tasks: interactiveTasks,
				tasksLoader: requiresPrefilteredTaskSet
					? async () => {
							const snapshot = await core.readTaskSnapshot({ refreshCrossBranch: false });
							const matches = await core.searchRecords(
								{ query, types: ["task"], filters },
								{ refreshCrossBranch: false },
							);
							return {
								tasks: matches.filter((hit) => hit.type === "task").map((hit) => hit.task),
								statuses: snapshot.config?.statuses ?? [],
								readinessTasks: snapshot.tasks,
							};
						}
					: undefined,
				filter: {
					title: query ? `Search: ${query}` : "Search",
					filterDescription: buildSearchFilterDescription({
						status: statusFilter,
						excludeStatus: filters.excludeStatus,
						type: filters.type,
						priority: priorityFilter,
						assignee: filters.assignee,
						labels: filters.labels,
						query: query ?? "",
						modifiedFiles: filters.modifiedFiles ?? [],
					}),
					status: statusFilter,
					excludeStatus: filters.excludeStatus,
					type: filters.type,
					priority: priorityFilter,
					labels: filters.labels,
					labelMatch: filters.labelMatch,
					searchQuery: query ?? "", // Pre-populate search with the query
				},
			});
			cleanup();
		});

	function buildSearchFilterDescription(filters: {
		status?: string | string[];
		excludeStatus?: string[];
		type?: string[];
		priority?: SearchPriorityFilter;
		assignee?: string[];
		labels?: string[];
		query?: string;
		modifiedFiles?: string[];
	}): string {
		const parts: string[] = [];
		if (filters.query) {
			parts.push(`Query: ${filters.query}`);
		}
		if (filters.status) {
			const statusText = Array.isArray(filters.status) ? filters.status.join(", ") : filters.status;
			parts.push(`Status: ${statusText}`);
		}
		if (filters.excludeStatus?.length) {
			parts.push(`Exclude status: ${filters.excludeStatus.join(", ")}`);
		}
		if (filters.type?.length) {
			parts.push(`Type: ${filters.type.join(", ")}`);
		}
		if (filters.priority) {
			parts.push(`Priority: ${filters.priority}`);
		}
		if (filters.assignee?.length) {
			parts.push(`Assignee: ${filters.assignee.join(", ")}`);
		}
		if (filters.labels?.length) {
			parts.push(`Labels: ${filters.labels.join(", ")}`);
		}
		if (filters.modifiedFiles?.length) {
			parts.push(`Modified files: ${filters.modifiedFiles.join(", ")}`);
		}
		return parts.join(" • ");
	}

	/** Plain search output groups results by type, in this order and under these headings. */
	const SEARCH_RESULT_TYPES = ["task", "document", "decision"] as const;
	const SEARCH_RESULT_HEADINGS: Record<SearchResultType, string> = {
		task: "Tasks:",
		document: "Documents:",
		decision: "Decisions:",
	};

	/** Plain text groups results by type. JSON keeps relevance order. */
	function searchResultsInPrintedOrder(results: SearchResult[], outputMode: "plain" | "json"): SearchResult[] {
		if (outputMode === "json") return results;
		return SEARCH_RESULT_TYPES.flatMap((type) => results.filter((result) => result.type === type));
	}

	/** Prints search results given in plain printed order, under one heading per result type. */
	function printSearchResults(results: SearchResult[]): void {
		const sections = SEARCH_RESULT_TYPES.flatMap((type) => {
			const rows = results
				.filter((result) => result.type === type)
				.map((result) => `  ${formatSearchResultRow(result)}`);
			return rows.length > 0 ? [[SEARCH_RESULT_HEADINGS[type], ...rows].join("\n")] : [];
		});
		console.log(sections.length > 0 ? sections.join("\n\n") : "No results found.");
	}

	function isTaskSearchResult(result: SearchResult): result is TaskSearchResult {
		return result.type === "task";
	}
}
