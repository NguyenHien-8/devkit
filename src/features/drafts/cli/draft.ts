import type { Command } from "commander";
import { addHelpSchema, priorityType, taskType } from "../../../app/cli/help-schema.ts";
import { draftListJson, printJson, toCompactTaskJson } from "../../../app/cli/json-output.ts";
import { formatDraftListRow } from "../../../app/cli/list-row-plain-text.ts";
import {
	createMultiValueAccumulator,
	isPlainRequested,
	labelOptionValues,
	olderLabelsSpelling,
	readAuthor,
	resolveListOutput,
	shouldAutoPlain,
} from "../../../app/cli/options.ts";
import { requireProjectRoot, requireRuntimeCwd } from "../../../app/cli/project.ts";
import { reportRefusal } from "../../../app/cli/report-refusal.ts";
import { Core } from "../../../app/index.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { isAmbiguousIdError } from "../../../shared/entity-id.ts";
import { parseClearableStringList, parseDelimitedStringList } from "../../../shared/list-values.ts";
import {
	addListWindowOptions,
	type ListWindowOptions,
	printListWindow,
	selectListWindow,
} from "../../../shared/list-window.ts";
import { parseDraftSort, readDraftList } from "../../records/services/project-list-queries.ts";
import { DRAFT_PREFIX, normalizeId } from "../../settings/domain/prefix-config.ts";
import {
	configureEditCommand,
	draftEditTarget,
	EDIT_LIST_MUTATION_NOTE,
	FORCE_COMPLETION_HELP,
	runEditCommand,
	TASK_REVISION_NOTE,
} from "../../tasks/cli/edit.ts";
import { formatTaskPlainText } from "../../tasks/cli/task-plain-text.ts";
import { loadTaskDetail } from "../../tasks/domain/task-detail.ts";
import { formatVacatedIdCleanupMessage } from "../../tasks/domain/task-links.ts";
import { DRAFT_SORT_FIELDS } from "../../tasks/domain/task-sorting.ts";
import { viewTaskEnhanced } from "../../tasks/tui/task-viewer-with-search.ts";
import { runSuperprojectDraftList } from "../../workspaces/cli/subproject-read.ts";
export function registerDraftCommands(program: Command) {
	async function viewDraftById(core: Core, taskId: string, options?: { plain?: boolean }): Promise<void> {
		try {
			const draft = (await core.filesystem.loadDraft(taskId)) ?? (await core.filesystem.loadArchivedDraft(taskId));
			if (!draft) {
				console.error(`Draft ${taskId} not found.`);
				process.exitCode = 1;
				return;
			}
			const usePlainOutput = isPlainRequested(options) || shouldAutoPlain;
			if (usePlainOutput) {
				console.log(formatTaskPlainText(await loadTaskDetail(core, draft), { showRevision: true }));
				return;
			}
			await viewTaskEnhanced(draft, { startWithDetailFocus: true, core });
		} catch (error) {
			if (isAmbiguousIdError(error)) {
				console.error(error.message);
				process.exitCode = 1;
				return;
			}
			throw error;
		}
	}

	const draftCmd = program.command("draft").description("capture, list, edit, and promote draft ideas");

	const draftListCommand = addHelpSchema(draftCmd.command("list"), {
		examples: [
			"devkit draft list",
			"devkit draft list --archived --plain",
			"devkit draft list --json",
			"devkit draft list --sort id --max-count 20",
		],
	})
		.description("list all drafts")
		.option("--archived", "list archived drafts instead of active ones")
		.option("--sort <field>", `sort drafts by field (${DRAFT_SORT_FIELDS.join(", ")}; default: priority)`);
	addListWindowOptions(draftListCommand)
		.option("--plain", "print plain text output (default outside interactive terminals)")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options: ListWindowOptions & { plain?: boolean; sort?: string; archived?: boolean }) => {
			const listOutput = await resolveListOutput({ ...options, plain: isPlainRequested(options) }, draftListCommand);
			if (!listOutput) return;
			const initialContext = await findDevKitContext(await requireRuntimeCwd());
			if (initialContext?.kind === "workspace") {
				await runSuperprojectDraftList(initialContext.root, options, listOutput);
				return;
			}
			const { outputMode, listWindow } = listOutput;
			const sortField = await reportRefusal(() => parseDraftSort(options.sort));
			if (!sortField) return;
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			await core.ensureConfigLoaded();
			// A workspace root reads the drafts of each of its projects the same way (src/features/workspaces/services/superproject-queries.ts).
			const sortedDrafts = await readDraftList(core, Boolean(options.archived), sortField);

			if (outputMode === "json") {
				const page = selectListWindow(sortedDrafts, listWindow);
				printJson(draftListJson(page.items.map(toCompactTaskJson), page));
				return;
			}

			if (outputMode !== "interactive" || options.archived || sortedDrafts.length === 0) {
				// Plain text output for non-interactive environments (and archived drafts)
				printListWindow(sortedDrafts, listWindow, (windowDrafts) => {
					if (windowDrafts.length === 0) {
						console.log(options.archived ? "No archived drafts found." : "No drafts found.");
						return;
					}
					console.log(options.archived ? "Archived drafts:" : "Drafts:");
					for (const draft of windowDrafts) {
						console.log(`  ${formatDraftListRow(draft)}`);
					}
				});
				return;
			}

			const { runDevKitTuiShell } = await import("../../../app/tui/app-shell.ts");
			await runDevKitTuiShell({
				core,
				initialTab: "drafts",
			});
		});

	addHelpSchema(draftCmd.command("create <title>"), {
		arguments: [{ name: "title", description: "Draft title" }],
		markdownFlag: "description",
		examples: ['devkit draft create "Spike GraphQL" -d "Explore schema caching"'],
	})
		.description("create a new draft")
		.option("-d, --description <text>", "draft description")
		.option("--desc <text>", "alias for --description")
		.option(
			"-a, --assignee <assignees>",
			'assign draft to one or more @names (comma-separated or repeatable; "" leaves unassigned)',
			createMultiValueAccumulator(),
		)
		.option("-s, --status <status>", 'draft status (only "Draft" is accepted)')
		.option("-l, --label <labels>", "set draft labels (comma-separated or repeatable)", createMultiValueAccumulator())
		.addOption(olderLabelsSpelling())
		.action(async (title: string, options) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			await core.ensureConfigLoaded();
			try {
				const { task, filePath } = await core.createTaskFromInput({
					title,
					description: options.description || options.desc ? String(options.description || options.desc) : undefined,
					status: "Draft",
					assignee: parseClearableStringList(options.assignee),
					labels: parseDelimitedStringList(labelOptionValues(options)),
				});
				console.log(`Created draft ${task.id}`);
				console.log(`File: ${filePath}`);
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});

	const draftEditCommand = addHelpSchema(draftCmd.command("edit [taskId]"), {
		arguments: [{ name: "taskId", description: "Draft ID to update (prompted in interactive terminals when omitted)" }],
		options: [
			{
				flag: "--status",
				description: 'draft status (only "Draft" is valid; use draft promote to move onto the board)',
			},
			{ flag: "--priority", description: () => `set priority: ${priorityType()}` },
			{ flag: "--type", description: () => `set task type: ${taskType()} (pass "" to clear)` },
		],
		markdownFlag: "description",
		notes: [TASK_REVISION_NOTE, EDIT_LIST_MUTATION_NOTE],
		examples: ['devkit draft edit DRAFT-1 -t "Renamed draft"', "devkit draft edit DRAFT-1 --check-ac 1"],
	}).description("edit an existing draft");
	configureEditCommand(draftEditCommand).action(async (taskId: string | undefined, options) => {
		await runEditCommand(draftEditTarget, taskId ? [taskId] : [], options);
	});

	addHelpSchema(draftCmd.command("archive <taskId>"), {
		arguments: [{ name: "taskId", description: "Active draft ID to archive" }],
		notes: [
			"Moves the draft to devkit/archive/drafts/ where it stays viewable via 'devkit draft view' and listable via 'devkit draft list --archived'.",
		],
		examples: ["devkit draft archive DRAFT-1"],
	})
		.description("archive a draft")
		.action(async (taskId: string) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			try {
				// The argument itself selects the draft file; re-resolving by its frontmatter ID could
				// target a different file when a draft filename and its ID have drifted apart.
				if (await core.archiveDraft(taskId)) {
					console.log(`Archived draft ${normalizeId(taskId, DRAFT_PREFIX)}`);
				} else {
					console.error(`Draft ${taskId} not found.`);
					process.exitCode = 1;
				}
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});

	addHelpSchema(draftCmd.command("restore <taskId>"), {
		arguments: [{ name: "taskId", description: "Archived draft ID to restore" }],
		notes: ["Moves an archived draft back to devkit/drafts/ so it can be edited or promoted again."],
		examples: ["devkit draft restore DRAFT-1"],
	})
		.description("restore an archived draft")
		.action(async (taskId: string) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			try {
				if (await core.restoreDraft(taskId)) {
					console.log(`Restored draft ${normalizeId(taskId, DRAFT_PREFIX)}`);
				} else {
					console.error(`Draft ${taskId} not found.`);
					process.exitCode = 1;
				}
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});

	addHelpSchema(draftCmd.command("delete <taskId>"), {
		arguments: [{ name: "taskId", description: "Archived draft ID to delete permanently" }],
		notes: [
			"Archive the draft first with 'devkit draft archive <id>'. Permanently removes the archived draft file without a prompt.",
			"Removes dependencies and references that other tasks and drafts hold to it (printing changed records). A task or draft whose ID several files claim, or a draft whose ID does not match its file name, keeps the link and is printed as not cleaned.",
		],
		examples: ["devkit draft archive DRAFT-1", "devkit draft delete DRAFT-1"],
	})
		.description("permanently delete an archived draft")
		.action(async (taskId: string) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			try {
				const deletion = await core.deleteDraft(taskId);
				if (deletion.success) {
					console.log(`Deleted draft ${deletion.id}`);
					const cleanupMessage = formatVacatedIdCleanupMessage(deletion.id, deletion);
					if (cleanupMessage) console.log(cleanupMessage);
				} else {
					console.error(`Draft ${taskId} not found.`);
					process.exitCode = 1;
				}
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});

	addHelpSchema(draftCmd.command("promote <taskId>"), {
		arguments: [{ name: "taskId", description: "Active draft ID to promote into a board task" }],
		notes: [
			"Allocates the next task ID in devkit/tasks/ and moves the draft onto the board.",
			"Dependencies and references follow the record to its new ID. The command lists the records it updates.",
		],
		examples: ["devkit draft promote DRAFT-1"],
	})
		.description("promote draft to task")
		.option("--force", FORCE_COMPLETION_HELP)
		.option("--author <name>", "self-reported author for the workflow entry", readAuthor)
		.action(async (taskId: string, options: { force?: boolean; author?: string }) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			try {
				// Same as archive: the argument selects the file, so it must not be re-resolved by ID.
				const promoted = await core.promoteDraft(taskId, undefined, { force: options.force, author: options.author });
				if (promoted) {
					const id = normalizeId(taskId, DRAFT_PREFIX);
					console.log(`Promoted draft ${id} to task ${promoted.task.id}`);
					const message = formatVacatedIdCleanupMessage(id, promoted);
					if (message) console.log(message);
				} else {
					console.error(`Draft ${taskId} not found.`);
					process.exitCode = 1;
				}
			} catch (error) {
				console.error(error instanceof Error ? error.message : String(error));
				process.exitCode = 1;
			}
		});

	addHelpSchema(draftCmd.command("view <taskId>"), {
		arguments: [{ name: "taskId", description: "Active or archived draft ID to display" }],
		examples: ["devkit draft view DRAFT-1", "devkit draft view DRAFT-1 --plain"],
	})
		.description("display draft details")
		.option("--plain", "print plain text output (default outside interactive terminals)")
		.action(async (taskId: string, options) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			await viewDraftById(core, taskId, options);
		});

	draftCmd
		.argument("[taskId]")
		.option("--plain", "use plain text output")
		.action(async (taskId: string | undefined, options: { plain?: boolean }) => {
			if (!taskId) {
				draftCmd.help();
				return;
			}

			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			await viewDraftById(core, taskId, options);
		});
}
