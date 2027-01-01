import * as clack from "@clack/prompts";
import type { Command, OptionValues } from "commander";
import { exitIfTerminated } from "../../../app/cli/cli-parent.ts";
import { addHelpSchema, priorityType, statusType, taskType } from "../../../app/cli/help-schema.ts";
import { formatJson, printJson, taskListJson, taskViewJson, toTaskSummaryJson } from "../../../app/cli/json-output.ts";
import { formatTaskListRow } from "../../../app/cli/list-row-plain-text.ts";
import {
	createMultiValueAccumulator,
	getReadOutputMode,
	hasInteractiveTTY,
	labelOptionValues,
	olderLabelsSpelling,
	printMissingRequiredArgument,
	readAuthor,
	reportCommandFailure,
	resolveListOutput,
} from "../../../app/cli/options.ts";
import { requireProjectRoot, requireRuntimeCwd } from "../../../app/cli/project.ts";
import type { ReadOutputMode, ReadOutputOptions } from "../../../app/cli/read-output-mode.ts";
import { reportRefusal } from "../../../app/cli/report-refusal.ts";
import { watchTaskLists } from "../../../app/cli/watch-json.ts";
import { Core } from "../../../app/index.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { parseClearableStringList, parseDelimitedStringList, toStringArray } from "../../../shared/list-values.ts";
import {
	addListWindowOptions,
	formatListWindowFooter,
	readPositiveIntegerOption,
	selectListWindow,
} from "../../../shared/list-window.ts";
import { getValidStatuses } from "../../../shared/status.ts";
import { checkpointHelp, prepareCheckpoint } from "../../continuity/cli/continuity.ts";
import {
	formatBranchTaskIdWarning,
	formatDuplicateTaskIdWarning,
	formatUnreadableTaskFilesWarning,
} from "../../records/domain/duplicate-detection.ts";
import {
	parseTaskListQuery,
	readTaskList,
	readTaskListItems,
	resolveParentTask,
} from "../../records/services/project-list-queries.ts";
import {
	commandWorkspaceRead,
	resolveSuperprojectTaskForView,
	runSuperprojectTaskList,
} from "../../workspaces/cli/subproject-read.ts";
import { multipleProjectsMessage } from "../../workspaces/services/superproject-queries.ts";
import { processAcceptanceCriteriaOptions } from "../domain/task-builders.ts";
import { TaskCompletionConflict } from "../domain/task-completion.ts";
import { loadTaskDetail } from "../domain/task-detail.ts";
import { formatVacatedIdCleanupMessage } from "../domain/task-links.ts";
import { LOCAL_TASK_LOOKUP_HINT, taskIdsEqual, taskNotFoundMessage } from "../domain/task-path.ts";
import { sectionTasks, sortTasks, TASK_SORT_FIELDS } from "../domain/task-sorting.ts";
import { findLocalDuplicateTaskIds } from "../services/duplicate-task-repair.ts";
import { viewTaskEnhanced } from "../tui/task-viewer-with-search.ts";
import type { Task, TaskListFilter } from "../types/tasks.ts";
import {
	configureEditCommand,
	EDIT_LIST_MUTATION_NOTE,
	FORCE_COMPLETION_HELP,
	runEditCommand,
	saveTaskWizard,
	TASK_REVISION_NOTE,
	taskEditTarget,
} from "./edit.ts";
import { hasCreateFieldFlags, validateTaskListFlags } from "./edit-options.ts";
import { runTaskFlow } from "./task-flow.ts";
import { formatTaskPlainText } from "./task-plain-text.ts";
import { runTaskCreateWizard } from "./task-wizard.ts";

export async function printTaskIntegrityWarnings(core: Core): Promise<boolean> {
	const snapshot = await core.readTaskSnapshot({ refreshCrossBranch: false });
	const unreadableTaskFiles = await core.fs.findUnreadableTaskFiles(snapshot);
	if (unreadableTaskFiles.length > 0) console.error(formatUnreadableTaskFilesWarning(unreadableTaskFiles));
	const groups = await findLocalDuplicateTaskIds(core, snapshot);
	if (groups.length === 0) {
		const warning = formatBranchTaskIdWarning(snapshot.identityIndex?.getContestedIds());
		if (warning) console.error(warning);
		return false;
	}
	console.error(formatDuplicateTaskIdWarning(groups));
	process.exitCode = 1;
	return true;
}

export function registerTaskCommands(program: Command) {
	const taskCmd = program.command("task").aliases(["tasks"]).description("create, list, view, edit, and manage tasks");

	/** `--json` and `--plain` may be given to the parent `task` command as well as to its subcommand. */
	function taskReadOptions(options: ReadOutputOptions): ReadOutputOptions {
		const taskOptions = taskCmd.opts<ReadOutputOptions>();
		return {
			json: Boolean(options.json || taskOptions.json),
			plain: Boolean(options.plain || taskOptions.plain),
		};
	}

	function getTaskReadOutputMode(options: ReadOutputOptions): ReadOutputMode | null {
		return getReadOutputMode(taskReadOptions(options));
	}

	taskCmd.hook("preSubcommand", (command, subcommand) => {
		if (command.opts().json && !["list", "view", "flow"].includes(subcommand.name())) {
			// Reported by the subcommand, like any other option it does not accept.
			subcommand.error("error: unknown option '--json'", { code: "commander.unknownOption", exitCode: 1 });
		}
	});

	addHelpSchema(taskCmd.command("create [title]"), {
		arguments: [{ name: "title", description: "Task title (prompted in interactive terminals when omitted)" }],
		options: [
			{ flag: "--status", description: () => `set status: ${statusType({ includeDraft: true })}` },
			{ flag: "--priority", description: () => `set priority: ${priorityType()}` },
			{ flag: "--type", description: () => `set task type: ${taskType()}` },
		],
		markdownFlag: "description",
		notes: [
			'Omitting -a applies configured defaultAssignee when set; pass -a "" to leave unassigned.',
			"--plan and --notes apply only to already-started work created in an active status; --final-summary applies only to verified work created in a terminal status.",
		],
		examples: [
			'devkit task create "Add OAuth" -d "Why OAuth is needed" --ac "Login succeeds"',
			'devkit task create "Fix session expiry" --type {{TASK_TYPE:1}} --priority high',
			'devkit task create "Show the cart total" --ref cartdrawer',
			'devkit task create "Export orders" --doc doc-1 --decision decision-1',
			'devkit task create -p {{TASK_ID:1}} "Add tests"',
		],
	})
		.description("create a new task")
		.optionsGroup("Task fields:")
		.option("-d, --description <text>", "why the task exists and non-obvious context")
		.option("--desc <text>", "alias for --description")
		.option("-s, --status <status>", "set task status")
		.option("--author <name>", "self-reported author for the initial workflow entry", readAuthor)
		.option("--force", FORCE_COMPLETION_HELP)
		.option("--priority <priority>", "set task priority")
		.option("--type <type>", "set task type")
		.option(
			"-a, --assignee <assignees>",
			'assign one or more @names (comma-separated or repeatable; "" leaves unassigned)',
			createMultiValueAccumulator(),
		)
		.option("--specification <id>", "link an active specification in this owner")
		.option("-m, --milestone <milestone>", "assign to an existing milestone by ID or title")
		.option("--due-date <date>", "set due date (YYYY-MM-DD)")
		.option("--ordinal <number>", "set non-negative manual ordering value")
		.option("--draft", "create in drafts instead of on the board")
		.optionsGroup("Checklists and body:")
		.option(
			"--ac <criteria>",
			"add a single-line acceptance criterion (repeatable; no line breaks)",
			createMultiValueAccumulator(),
		)
		.option(
			"--acceptance-criteria <criteria>",
			"set acceptance criteria (repeatable single lines)",
			createMultiValueAccumulator(),
		)
		.option(
			"--dod <item>",
			"add one single-line Definition of Done item (repeat --dod for each item)",
			createMultiValueAccumulator(),
		)
		.option("--no-dod-defaults", "skip project Definition of Done defaults")
		.option("--plan <text>", "record plan (active status only)")
		.option("--checkpoint <family>", checkpointHelp)
		.option("--notes <text>", "record implementation notes (active status only)")
		.option("--final-summary <text>", "record completion summary (terminal status only)")
		.optionsGroup("Links and relationships:")
		.option("-l, --label <labels>", "set task labels (comma-separated or repeatable)", createMultiValueAccumulator())
		.addOption(olderLabelsSpelling())
		.option("-p, --parent <taskId>", "specify existing parent task ID, not a milestone ID")
		.option(
			"--dep <taskIds>",
			"set dependencies on tasks in the same project (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--depends-on <taskIds>", "alias for --dep", createMultiValueAccumulator())
		.option(
			"--ref <reference>",
			"set references: URL, path, architecture element ID or flow ID (repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--doc <documentation>", "link documentation ID, URL, or path (repeatable)", createMultiValueAccumulator())
		.option(
			"--decision <decisions>",
			"link project decisions that govern this task (IDs, comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--modified-file <path>",
			"record project-relative modified file path (repeatable)",
			createMultiValueAccumulator(),
		)
		.optionsGroup("Output:")
		.option("--plain", "print plain text confirmation (default)")
		.action(async (title: string | undefined, options) => {
			const shouldUseWizard = hasInteractiveTTY && title === undefined && !hasCreateFieldFlags(options);
			if (!shouldUseWizard && (title === undefined || title.trim().length === 0)) {
				printMissingRequiredArgument("title");
				return;
			}

			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			await core.ensureConfigLoaded();
			if (options.checkpoint !== undefined && (shouldUseWizard || options.draft)) {
				console.error("--checkpoint requires an explicit active Task.");
				process.exitCode = 1;
				return;
			}

			if (shouldUseWizard) {
				const statuses = await getValidStatuses(core);
				const config = await core.fs.loadConfig();
				const wizardInput = await runTaskCreateWizard({
					statuses,
					priorities: config?.priorities,
					types: config?.types,
				});
				if (!wizardInput) {
					clack.cancel("Task create cancelled.");
					return;
				}
				try {
					const created = await saveTaskWizard((force) => core.createTaskFromInput({ ...wizardInput, force }));
					if (!created) return;
					const { task, filePath } = created;
					console.log(`Created task ${task.id}`);
					if (filePath) {
						console.log(`File: ${filePath}`);
					}
				} catch (error) {
					console.error(error instanceof Error ? error.message : String(error));
					process.exitCode = 1;
				}
				return;
			}

			const createAsDraft = Boolean(options.draft);
			let ordinalValue: number | undefined;

			if (options.ordinal !== undefined) {
				const parsed = Number(options.ordinal);
				if (!Number.isFinite(parsed) || parsed < 0) {
					console.error(`Invalid ordinal: ${options.ordinal}. Must be a non-negative number.`);
					process.exitCode = 1;
					return;
				}
				ordinalValue = parsed;
			}

			const listFlagError = validateTaskListFlags(options, "create");
			if (listFlagError) {
				console.error(listFlagError);
				process.exitCode = 1;
				return;
			}

			const dependencies = parseDelimitedStringList([
				...toStringArray(options.dependsOn),
				...toStringArray(options.dep),
			]);

			try {
				const checkpoint =
					options.checkpoint === undefined
						? undefined
						: await prepareCheckpoint(core, options.checkpoint, options.status);
				const criteria = processAcceptanceCriteriaOptions(options);
				const { task, filePath } = await core.createTaskFromInput({
					title: title ?? "",
					author: options.author,
					description: options.description || options.desc ? String(options.description || options.desc) : undefined,
					status: createAsDraft ? "Draft" : options.status ? String(options.status) : undefined,
					force: options.force,
					dueDate: typeof options.dueDate === "string" ? options.dueDate : undefined,
					assignee: parseClearableStringList(options.assignee),
					labels: parseDelimitedStringList(labelOptionValues(options)),
					dependencies,
					references: parseDelimitedStringList(options.ref),
					documentation: parseDelimitedStringList(options.doc),
					decisions: parseDelimitedStringList(options.decision),
					modifiedFiles: parseDelimitedStringList(options.modifiedFile),
					parentTaskId: options.parent ? String(options.parent) : undefined,
					priority: options.priority ? String(options.priority) : undefined,
					type: options.type !== undefined ? String(options.type) : undefined,
					...(ordinalValue !== undefined ? { ordinal: ordinalValue } : {}),
					milestone: options.milestone,
					specification: options.specification,
					implementationPlan: options.plan ? String(options.plan) : undefined,
					implementationNotes: options.notes ? String(options.notes) : undefined,
					finalSummary: options.finalSummary ? String(options.finalSummary) : undefined,
					acceptanceCriteria: criteria.map((text) => ({ text, checked: false })),
					definitionOfDoneAdd: toStringArray(options.dod),
					disableDefinitionOfDoneDefaults: options.dodDefaults === false,
				});

				if (createAsDraft) {
					console.log(`Created draft ${task.id}`);
					console.log(`File: ${filePath}`);
					return;
				}

				console.log(`Created task ${task.id}`);
				console.log(`File: ${filePath}`);
				await checkpoint?.(task);
			} catch (error) {
				// This command cannot check items, so it does not repeat the --check-* advice of the message.
				if (error instanceof TaskCompletionConflict) console.error(`${error.reason} Use --force to create it anyway.`);
				else console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});

	/**
	 * Prints the sections of a plain task list: each status under its heading, or the one section of
	 * a flat priority list under its own heading with the status on every row.
	 */
	function formatTaskSections(tasks: Task[], sortField: string | undefined, statuses: string[]): string {
		const chunks: string[] = [];
		for (const section of sectionTasks(tasks, sortField, statuses)) {
			if (section.status === null) {
				chunks.push("Tasks (sorted by priority):\n");
				for (const task of section.tasks) {
					chunks.push(`  ${formatTaskListRow(task, { includeStatus: true })}\n`);
				}
				continue;
			}
			chunks.push(`${section.status || "No Status"}:\n`);
			for (const task of section.tasks) {
				chunks.push(`  ${formatTaskListRow(task)}\n`);
			}
			chunks.push("\n");
		}
		return chunks.join("");
	}

	async function runTaskList(options: OptionValues, emitOutput?: (text: string) => void) {
		// The read options merge in `--json` and `--plain` given to the parent `task` command.
		const mergedOptions = { ...options, ...taskReadOptions(options) };
		const listOutput = await resolveListOutput(mergedOptions, taskListCommand);
		if (!listOutput) return;
		const initialContext = await findDevKitContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			await runSuperprojectTaskList(initialContext.root, mergedOptions, listOutput);
			return;
		}
		const { outputMode, listWindow } = listOutput;
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const hasDuplicateIds = await printTaskIntegrityWarnings(core);
		const cleanup = () => {
			core.disposeSearchService();
			core.disposeContentStore();
		};
		if (hasDuplicateIds && outputMode === "json") {
			cleanup();
			return;
		}
		// A workspace root runs the same query in each of its projects (src/features/workspaces/services/superproject-queries.ts).
		const query = await reportRefusal(() => parseTaskListQuery(core, options));
		if (!query) {
			cleanup();
			return;
		}
		const { parent } = query;

		if (outputMode !== "interactive") {
			// Resolve the parent before reading children so an ambiguous ID never emits task data.
			let parentTaskId: string | undefined;
			if (parent) {
				try {
					parentTaskId = await resolveParentTask(core, parent);
				} catch (error) {
					console.error(error instanceof Error ? error.message : String(error));
					process.exitCode = 1;
					cleanup();
					return;
				}
			}
			const config = await core.fs.loadConfig();

			// Ordering and the limit are the same whatever the rows carry. The sort was validated with the
			// query. Without one, sortTasks uses the default order of every task list.
			const narrowForDisplay = <T extends Task>(rows: T[]): T[] => {
				const sorted = sortTasks(rows, query.sort, config?.priorities);
				return query.limit !== undefined ? sorted.slice(0, query.limit) : sorted;
			};

			// Readiness needs the archived corpus, so only the reads that use it pay for one: --ready
			// filters on the verdict and --json publishes it.
			if (outputMode === "json") {
				const items = await readTaskListItems(core, query, parentTaskId);
				const page = selectListWindow(narrowForDisplay(items), listWindow);
				const formatted = formatJson(taskListJson(page.items.map(toTaskSummaryJson), page));
				if (emitOutput) emitOutput(formatted);
				else process.stdout.write(formatted);
				cleanup();
				return;
			}
			const displayTasks = narrowForDisplay(await readTaskList(core, query, parentTaskId));

			// The window is taken from the sorted list, as it is for JSON, so both formats select the same
			// tasks. Only the selected tasks are then split into the sections plain output prints.
			const statuses = config?.statuses || [];
			const page = selectListWindow(displayTasks, listWindow);
			let formatted = "";
			if (listWindow.count) {
				formatted = `${page.items.length}\n`;
			} else {
				if (page.items.length === 0 && page.total === 0) {
					formatted = parent ? `No child tasks found for parent task ${parent.displayId}.\n` : "No tasks found.\n";
				} else if (page.items.length > 0) {
					formatted = formatTaskSections(page.items, options.sort, statuses);
				}
				const footer = formatListWindowFooter(page, listWindow);
				if (footer) formatted += `${footer}\n`;
			}
			if (emitOutput) emitOutput(formatted);
			else process.stdout.write(formatted);
			cleanup();
			return;
		}

		const { filters } = query;
		let filterDescription = "";
		let title = "Tasks";
		const activeFilters: string[] = [];
		if (options.status) activeFilters.push(`Status: ${options.status}`);
		if (filters.excludeStatus) {
			const excluded = Array.isArray(filters.excludeStatus) ? filters.excludeStatus : [filters.excludeStatus];
			activeFilters.push(`Exclude status: ${excluded.join(", ")}`);
		}
		if (options.assignee) activeFilters.push(`Assignee: ${options.assignee}`);
		if (options.unassigned) activeFilters.push("Unassigned");
		if (options.ready) activeFilters.push("Ready");
		if (options.needsFeedback) activeFilters.push("Waiting for you");
		if (parent) {
			activeFilters.push(`Parent: ${parent.displayId}`);
		}
		if (filters.specification) activeFilters.push(`Specification: ${filters.specification}`);
		if (options.milestone) activeFilters.push(`Milestone: ${options.milestone}`);
		if (filters.priority) activeFilters.push(`Priority: ${filters.priority}`);
		if (filters.type) {
			const taskTypes = Array.isArray(filters.type) ? filters.type : [filters.type];
			activeFilters.push(`Type: ${taskTypes.join(", ")}`);
		}
		if (filters.labels) activeFilters.push(`Labels: ${filters.labels.join(", ")}`);
		if (query.search) activeFilters.push(`Search: ${query.search}`);
		if (query.limit !== undefined) activeFilters.push(`Limit: ${query.limit}`);
		if (options.sort) activeFilters.push(`Sort: ${options.sort}`);
		if (activeFilters.length > 0) {
			filterDescription = activeFilters.join(", ");
			title = `Tasks (${activeFilters.join(" • ")})`;
		}
		const initialUnifiedFilter: {
			status?: string | string[];
			excludeStatus?: string[];
			assignee?: string;
			milestone?: string;
			type?: string[];
			priority?: string;
			sort?: string;
			labels?: string[];
			labelMatch?: "all";
			searchQuery?: string;
			title?: string;
			filterDescription?: string;
			parentTaskId?: string;
			limit?: number;
			ready?: boolean;
			needsFeedback?: boolean;
		} = {
			status: filters.status,
			excludeStatus: Array.isArray(filters.excludeStatus) ? filters.excludeStatus : undefined,
			assignee: options.assignee,
			milestone: options.milestone,
			type: Array.isArray(filters.type) ? filters.type : filters.type ? [filters.type] : undefined,
			priority: filters.priority,
			sort: options.sort,
			labels: filters.labels,
			labelMatch: filters.labels ? "all" : undefined,
			title,
			filterDescription,
			parentTaskId: parent?.id,
			limit: query.limit,
			ready: options.ready,
			needsFeedback: options.needsFeedback,
		};
		if (query.search) {
			initialUnifiedFilter.searchQuery = query.search;
		}

		const { runUnifiedView } = await import("../../../app/tui/unified-view.ts");
		const interactiveLoaderFilters: TaskListFilter = {};
		if (options.assignee) {
			interactiveLoaderFilters.assignee = options.assignee;
		}
		if (options.unassigned) {
			interactiveLoaderFilters.unassigned = true;
		}
		if (parent) {
			interactiveLoaderFilters.parentTaskId = parent.id;
		}
		if (filters.specification) interactiveLoaderFilters.specification = filters.specification;
		// Keep filters the view has no control for in the loader.
		// Project deliberately does not: it travels in initialUnifiedFilter instead, so the
		// picker can widen it again. Loading a project-narrowed set would make that a no-op.
		const prefiltersDisplayList = Object.keys(interactiveLoaderFilters).length > 0;
		await runUnifiedView({
			core,
			initialView: "task-list",
			tasksLoader: async (updateProgress) => {
				updateProgress("Loading configuration...");
				const config = await core.fs.loadConfig();

				updateProgress("Loading tasks...");
				const tasks = await core.queryTasks({
					refreshCrossBranch: false,
					filters: Object.keys(interactiveLoaderFilters).length > 0 ? interactiveLoaderFilters : undefined,
					state: query.state,
				});

				// Throws before anything is displayed when the parent is missing or ambiguous.
				const resolvedParentId = parent ? await resolveParentTask(core, parent) : undefined;

				return {
					// The view orders these rows itself, from the sort in the filter below.
					tasks: resolvedParentId
						? tasks.filter((task) => task.parentTaskId && taskIdsEqual(resolvedParentId, task.parentTaskId))
						: tasks,
					statuses: config?.statuses || [],
					// The filters above narrow what is displayed. Dependency readiness must still see
					// every task, or a dependency assigned to someone else reads as unknown.
					readinessTasks: prefiltersDisplayList ? await core.queryTasks({ refreshCrossBranch: false }) : undefined,
				};
			},
			filter: initialUnifiedFilter,
		});
		cleanup();
	}

	const MILESTONE_FILTER_NOTE =
		"Within each project, -m prefers the active milestone for a reused title. Use the archived milestone's ID to select it. In a workspace, linked tasks are included.";

	addHelpSchema(taskCmd.command("flow"), {
		notes: [
			"Each step waits for every prerequisite. Outside blockers stay visible when filtering.",
			"Flow compares priority, immediate unlocks, then total dependent tasks. Tied leaders get no recommendation.",
			MILESTONE_FILTER_NOTE,
		],
		examples: ["devkit task flow", "devkit task flow -m m-1 --json"],
	})
		.description("show open tasks in dependency steps for each project")
		.option("-m, --milestone <milestone>", "filter by milestone ID or title")
		.option("--plain", "print plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options) => {
			const mode = getTaskReadOutputMode(options);
			if (!mode) return;
			try {
				const context = await findDevKitContext(await requireRuntimeCwd());
				const workspace = context?.kind === "workspace";
				await runTaskFlow(
					workspace ? context.root : await requireProjectRoot(),
					workspace,
					mode === "json",
					options.milestone,
				);
			} catch (error) {
				reportCommandFailure("Failed to show task flow", error);
			}
		});

	const taskListCommand = addHelpSchema(taskCmd.command("list"), {
		notes: [
			"Includes eligible Git branches and uncommitted changes in linked worktrees. Set checkActiveBranches to false for this checkout only.",
			"Status, labels and assignment follow their latest individual changes. A local task can stay blocked until a finished dependency reaches this checkout.",
			MILESTONE_FILTER_NOTE,
		],
		options: [
			{ flag: "--status", description: () => `filter by status: ${statusType({ multiple: true })}` },
			{ flag: "--exclude-status", description: () => `exclude status: ${statusType({ multiple: true })}` },
			{ flag: "--priority", description: () => `filter by priority: ${priorityType()}` },
			{ flag: "--type", description: () => `filter by task type: ${taskType({ multiple: true })}` },
		],
		examples: [
			"devkit task list --ready",
			'devkit task list --status "{{STATUS_INITIAL}}"',
			"devkit task list --needs-feedback --plain --watch",
			"devkit task list --json",
			"devkit task list --parent {{TASK_ID:1}}",
			'devkit task list --labels frontend,bug --search "login" --limit 10',
			'devkit task list --completed --search "oauth"',
			"devkit task list --archived",
			'devkit task list --status "{{STATUS_INITIAL}}" --count',
		],
	})
		.description("list tasks grouped by status")
		.optionsGroup("Filters:")
		.option("-s, --status <status>", "filter by status", createMultiValueAccumulator())
		.option("--exclude-status <status>", "exclude tasks by status", createMultiValueAccumulator())
		.option("-a, --assignee <assignee>", "filter by @name")
		.option("--unassigned", "only tasks without an assignee (cannot combine with --assignee)")
		.option("--specification <id>", "filter by specification ID or pinned reference")
		.option("-m, --milestone <milestone>", "filter by milestone ID or title (case-insensitive)")
		.option("-p, --parent <taskId>", "show subtasks of a parent task ID")
		.option("--priority <priority>", "filter by priority (one value)", createMultiValueAccumulator())
		.option("--type <type>", "filter by task type", createMultiValueAccumulator())
		.option(
			"-l, --labels <labels>",
			"require every listed label (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--search <query>", "search title, description, notes, comments, and metadata")
		.option("--needs-feedback", "only tasks with unanswered questions")
		.option("--ready", "only unblocked tasks in the first configured status")
		.option("--completed", "list completed tasks in devkit/completed/")
		.option("--archived", "list unfinished archived tasks in devkit/archive/tasks/")
		.optionsGroup("Ordering and paging:")
		.option(
			"--sort <field>",
			`sort order (${TASK_SORT_FIELDS.join(", ")}; default: ordinal, priority, ID). Newest uses creation time. Due dates are earliest first, missing dates last.`,
		)
		.option("--limit <number>", "cap total tasks after sorting");
	addListWindowOptions(taskListCommand)
		.optionsGroup("Output:")
		.option("--plain", "print plain text output (default outside interactive terminals)")
		.option("--json", "print versioned machine-readable JSON output")
		.option("--watch", "stream updated full lists on change (requires --plain or --json)")
		.action(async (options) => {
			if (!options.watch) {
				await runTaskList(options);
				return;
			}
			const mergedOptions = { ...options, ...taskReadOptions(options) };
			if (!mergedOptions.json && !mergedOptions.plain) {
				console.error("--watch requires --plain or --json.");
				process.exitCode = 1;
				return;
			}
			const listOutput = await resolveListOutput(mergedOptions, taskListCommand);
			if (!listOutput) return;
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectTaskList(initialContext.root, mergedOptions, listOutput);
				return;
			}
			const cwd = await requireProjectRoot();
			await watchTaskLists(
				async () => [cwd],
				async () => {
					let result: string | undefined;
					await runTaskList(options, (text) => {
						result = text;
					});
					return result;
				},
			);
			// Bun can retain a native stdout write after stream destruction when the reader
			// stops draining a pipe. Watch cleanup has finished; do not wait for that reader
			// after an explicit termination request.
			exitIfTerminated();
		});

	const taskEditCommand = addHelpSchema(taskCmd.command("edit [taskIds...]"), {
		arguments: [
			{
				name: "taskIds",
				description: "One or more task IDs (multiple IDs apply shared-field edits across every listed task)",
			},
		],
		options: [
			{ flag: "--status", description: () => `set status: ${statusType({ includeDraft: true })}` },
			{ flag: "--priority", description: () => `set priority: ${priorityType()}` },
			{ flag: "--type", description: () => `set task type: ${taskType()} (pass "" to clear)` },
		],
		markdownFlag: "description",
		notes: [
			TASK_REVISION_NOTE,
			EDIT_LIST_MUTATION_NOTE,
			"Edits change files in this checkout. If the task is already assigned, review the holder and repeat the edit for that task with the printed --take-over revision to confirm.",
		],
		examples: [
			'devkit task edit {{TASK_ID:1}} -s "{{STATUS_ACTIVE}}" -a @sara',
			"devkit task edit {{TASK_ID:1}} --type {{TASK_TYPE:1}}",
			"devkit task edit {{TASK_ID:1}} --check-ac 1 --check-dod 1",
			"devkit task edit {{TASK_ID:1}} --add-ref cartdrawer",
			"devkit task edit {{TASK_ID:1}} --add-modified-file src/parser.ts",
			"devkit task edit {{TASK_ID:1}} --add-doc doc-1 --add-decision decision-1",
			'devkit task edit {{TASK_ID:1}} {{TASK_ID:2}} -s "{{STATUS_ACTIVE}}"',
		],
	}).description("edit an existing task");
	taskEditCommand.option("--force", FORCE_COMPLETION_HELP);
	taskEditCommand.option("--checkpoint <family>", checkpointHelp);
	taskEditCommand.option(
		"--take-over <revision>",
		"confirm replacing or clearing the assignment shown by the previous edit",
	);
	configureEditCommand(taskEditCommand).action(async (taskIds: string[] | undefined, options) => {
		await runEditCommand(taskEditTarget, taskIds, options);
	});

	// Note: Implementation notes appending is handled via `task edit --append-notes` only.

	addHelpSchema(taskCmd.command("ask <taskId> <question>"), {
		arguments: [
			{ name: "taskId", description: "Task ID to ask about" },
			{ name: "question", description: "Question Markdown text to record on the task" },
		],
		notes: [
			"Multi-line Markdown values need real newlines (a literal \\n is stored as text), e.g. devkit task ask {{TASK_ID:1}} $'First line\\nSecond line'.",
			"Find tasks with unanswered questions using 'devkit task list --needs-feedback'.",
		],
		examples: ['devkit task ask {{TASK_ID:1}} "Which columns should this export include?" --author @sam'],
	})
		.description("ask a numbered question on a task")
		.option("--author <name>", "name to record with the question")
		.action(async (id: string, body: string, options: { author?: string }) => {
			const core = new Core(await requireProjectRoot());
			const task = await core.updateTaskFromInput(id, { askQuestion: { body, author: options.author } });
			console.log(`Asked Q${task.questions?.at(-1)?.index} on ${task.id}.`);
		});

	addHelpSchema(taskCmd.command("answer <taskId> <number> <answer>"), {
		arguments: [
			{ name: "taskId", description: "Task ID holding the question" },
			{ name: "number", description: "1-based question number shown by 'devkit task view'" },
			{ name: "answer", description: "Answer Markdown text to record under the question" },
		],
		notes: [
			"Multi-line Markdown values need real newlines (a literal \\n is stored as text), e.g. devkit task answer {{TASK_ID:1}} 1 $'First line\\nSecond line'.",
		],
		examples: ['devkit task answer {{TASK_ID:1}} 1 "Order ID and total." --author @alex'],
	})
		.description("append an answer to a task question. The first answer clears its open state")
		.option("--author <name>", "name to record with the answer")
		.action(async (id: string, number: string, body: string, options: { author?: string }) => {
			const index = await reportRefusal(() =>
				readPositiveIntegerOption(number, "Question number", "devkit task answer --help"),
			);
			if (index === undefined) return;
			const core = new Core(await requireProjectRoot());
			const task = await core.updateTaskFromInput(id, { answerQuestion: { index, body, author: options.author } });
			console.log(`Answered Q${index} on ${task.id}.`);
		});

	async function displayTask(
		taskId: string,
		outputMode: ReadOutputMode,
		viewer: "enhanced" | "unified",
	): Promise<void> {
		const initialContext = await findDevKitContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			await handleSuperprojectTaskView(initialContext.root, taskId, outputMode);
			return;
		}
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const localTasks = await core.queryTasks();
		const task = await core.getTaskWithSubtasks(taskId, localTasks, { refreshCrossBranch: false });
		if (!task) {
			console.error(`Task ${taskId} not found. ${LOCAL_TASK_LOOKUP_HINT}`);
			process.exitCode = 1;
			return;
		}

		const allTasks = localTasks.some((candidate) => taskIdsEqual(task.id, candidate.id))
			? localTasks
			: [...localTasks, task];

		// Plain text output for non-interactive environments
		if (outputMode === "json") {
			printJson(taskViewJson(await loadTaskDetail(core, task), cwd));
			return;
		}

		if (outputMode === "plain") {
			console.log(formatTaskPlainText(await loadTaskDetail(core, task), { showRevision: true }));
			return;
		}
		if (viewer === "enhanced") {
			await viewTaskEnhanced(task, { startWithDetailFocus: true, core, tasks: allTasks });
			return;
		}
		// Use unified view with detail focus and Tab switching support
		const { runUnifiedView } = await import("../../../app/tui/unified-view.ts");
		await runUnifiedView({
			core,
			initialView: "task-detail",
			selectedTask: task,
			tasks: allTasks,
		});
	}

	async function handleSuperprojectTaskView(
		superprojectRoot: string,
		taskId: string,
		outputMode: ReadOutputMode,
	): Promise<void> {
		const resolved = await resolveSuperprojectTaskForView(commandWorkspaceRead(superprojectRoot), taskId);
		if (resolved.kind === "not-found") {
			console.error(`Task ${taskId} not found across workspace projects.`);
			process.exitCode = 1;
			return;
		}
		if (resolved.kind === "ambiguous") {
			console.error(multipleProjectsMessage(`Task ${taskId}`, resolved.subprojects));
			process.exitCode = 1;
			return;
		}
		if (outputMode === "json") {
			printJson({
				project: resolved.scope.id,
				treePath: resolved.scope.treePath,
				...taskViewJson(await loadTaskDetail(resolved.core, resolved.task), resolved.scope.root),
			});
			return;
		}
		if (outputMode === "plain") {
			console.log(formatTaskPlainText(await loadTaskDetail(resolved.core, resolved.task), { showRevision: true }));
			return;
		}
		const { openSubprojectUnifiedSession } = await import("../../workspaces/tui/superproject-session.ts");
		await openSubprojectUnifiedSession(superprojectRoot, resolved.scope.localId, "task-detail", resolved.task);
	}

	addHelpSchema(taskCmd.command("view <taskId>"), {
		arguments: [{ name: "taskId", description: "Task ID to display" }],
		notes: ["In terminal task details, press Ctrl+G to read linked elements from a saved architecture map."],
		examples: ["devkit task view {{TASK_ID:1}}", "devkit task view {{TASK_ID:1}} --json"],
	})
		.description("display task details")
		.option("--plain", "print plain text output (default outside interactive terminals)")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (taskId: string, options) => {
			const outputMode = getTaskReadOutputMode(options);
			if (!outputMode) return;
			await displayTask(taskId, outputMode, "enhanced");
		});

	addHelpSchema(taskCmd.command("promote-answer <taskId> <number>"), {
		arguments: [
			{ name: "taskId", description: "Task ID containing the answered question" },
			{ name: "number", description: "1-based question number shown by 'devkit task view'" },
		],
		markdownFlag: "decision",
		notes: [
			"Only promote an answer that sets a rule for future work. Task-specific choices stay in Questions and Answers.",
			"Links one project decision per question. If several answers are listed, select one with --answer 2 for A2. The initial status is proposed when configured. Repeating the command returns the same record.",
		],
		examples: ['devkit task promote-answer {{TASK_ID:1}} 2 --title "Use UTC for all exports"'],
	})
		.description("propose a project decision from a task answer")
		.option("-t, --title <title>", "override the decision title (defaults to question first line)")
		.option("--answer <number>", "1-based answer number shown by task view")
		.option("--decision <text>", "override the decision text (defaults to the answer)")
		.action(async (id: string, number: string, edits: { title?: string; decision?: string; answer?: string }) => {
			const index = await reportRefusal(() =>
				readPositiveIntegerOption(number, "Question number", "devkit task promote-answer --help"),
			);
			if (index === undefined) return;
			const { answer, ...overrides } = edits;
			const selection =
				answer === undefined
					? undefined
					: await reportRefusal(() =>
							readPositiveIntegerOption(answer, "Answer number", "devkit task promote-answer --help"),
						);
			if (answer !== undefined && selection === undefined) return;
			const core = new Core(await requireProjectRoot());
			const record = await core.promoteTaskAnswer(id, index, { ...overrides, answer: selection });
			console.log(`${record.id} - ${record.title}`);
		});

	addHelpSchema(taskCmd.command("archive <taskId>"), {
		arguments: [{ name: "taskId", description: "Task ID to archive (in any status)" }],
		notes: [
			"Moves finished tasks (in the final status) to devkit/completed/ and unfinished tasks to devkit/archive/tasks/. Its ID stays reserved, links are preserved, no other task is changed, and the off-board record is read-only.",
		],
		examples: ["devkit task archive {{TASK_ID:1}}"],
	})
		.description("move a task off the board, keeping its ID and links")
		.action(async (taskId: string) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			const moved = await core.archiveTaskWithDestination(taskId);
			if (!moved) {
				console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
				process.exitCode = 1;
				return;
			}
			const folder =
				moved.destination === "completed"
					? `${core.fs.devkitDirName}/completed/`
					: `${core.fs.devkitDirName}/archive/tasks/`;
			console.log(`Archived task ${moved.id} (${folder})`);
		});

	addHelpSchema(taskCmd.command("delete <taskId>"), {
		arguments: [{ name: "taskId", description: "Off-board task ID to delete" }],
		notes: [
			"A task must be moved off the board first (devkit task archive). Unfinished tasks in devkit/archive/tasks/ delete without a prompt; completed records in devkit/completed/ require --force.",
			"Releases the ID once no other branch or worktree still holds the task, removes dependencies and references that other tasks and drafts hold to it (printing changed records), and refuses if subtasks or draft subtasks still exist. A task or draft whose ID several files claim, or a draft whose ID does not match its file name, keeps the link and is printed as not cleaned.",
		],
		examples: [
			"devkit task archive {{TASK_ID:1}}",
			"devkit task delete {{TASK_ID:1}}",
			"devkit task delete {{TASK_ID:2}} --force",
		],
	})
		.description(
			"permanently delete an off-board task and release its ID once no other branch or worktree still holds the task",
		)
		.option("--force", "permanently delete a completed record in devkit/completed/")
		.action(async (taskId: string, options: { force?: boolean }) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			const task = await core.getTask(taskId);
			const deletion = task ? await core.deleteTask(task.id, undefined, { force: Boolean(options.force) }) : null;
			if (!task || !deletion?.success) {
				console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
				process.exitCode = 1;
				return;
			}
			console.log(`Deleted task ${task.id}`);
			const cleanupMessage = formatVacatedIdCleanupMessage(task.id, deletion);
			if (cleanupMessage) {
				console.log(cleanupMessage);
			}
		});

	addHelpSchema(taskCmd.command("restore <taskId>"), {
		arguments: [{ name: "taskId", description: "Completed or archived off-board task ID to restore" }],
		notes: ["Completed and archived off-board tasks are read-only, so restore a task before editing it."],
		examples: ["devkit task restore {{TASK_ID:1}}"],
	})
		.description("move an off-board task back to the board, keeping its ID and status")
		.action(async (taskId: string) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			const task = await core.getTask(taskId);
			if (!task || !(await core.restoreTask(task.id))) {
				console.error(`${taskNotFoundMessage(taskId)} ${LOCAL_TASK_LOOKUP_HINT}`);
				process.exitCode = 1;
				return;
			}
			console.log(`Restored task ${task.id}`);
		});

	// A removal notice, not a command: `task complete` was replaced by `task archive`. The entry only
	// answers people and scripts that still call it. It is hidden from help and completion, accepts
	// whatever follows its name, changes nothing and exits non-zero. With `--json` the task-level
	// check above answers first, so that call gets the parser's "unknown option" message instead.
	taskCmd
		.command("complete [ignored...]", { hidden: true })
		.allowUnknownOption()
		.helpOption(false)
		.action(() => {
			console.error("devkit task complete was removed. Use devkit task archive <id>.");
			process.exitCode = 1;
		});

	addHelpSchema(taskCmd.command("demote <taskId>"), {
		arguments: [{ name: "taskId", description: "Task ID to move back to drafts" }],
		notes: [
			"Allocates the next draft ID in devkit/drafts/ and moves the task off the board.",
			"Dependencies and references follow the record to its new ID. The command lists the records it updates.",
		],
		examples: ["devkit task demote {{TASK_ID:1}}"],
	})
		.description("move a task back to drafts")
		.option("--author <name>", "self-reported author for the workflow entry", readAuthor)
		.action(async (taskId: string, options: { author?: string }) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			try {
				const demotion = await core.demoteTask(taskId, undefined, { author: options.author });
				if (demotion) {
					console.log(`Demoted task ${demotion.previousId} to draft ${demotion.task.id}`);
					const cleanupMessage = formatVacatedIdCleanupMessage(demotion.previousId, demotion);
					if (cleanupMessage) {
						console.log(cleanupMessage);
					}
				} else {
					console.error(`Task ${taskId} not found. ${LOCAL_TASK_LOOKUP_HINT}`);
					process.exitCode = 1;
				}
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});

	taskCmd
		.argument("[taskId]")
		.option("--plain", "use plain text output")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (taskId: string | undefined, options: { json?: boolean; plain?: boolean }) => {
			const outputMode = getReadOutputMode(options);
			if (!outputMode) return;
			// Handle single task view only
			if (!taskId) {
				taskCmd.help();
				return;
			}

			await displayTask(taskId, outputMode, "unified");
		});

	return taskCmd;
}
