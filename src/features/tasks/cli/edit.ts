import { readFile } from "node:fs/promises";
import { dirname, isAbsolute } from "node:path";
import * as clack from "@clack/prompts";
import type { Command, OptionValues } from "commander";
import {
	createMultiValueAccumulator,
	hasInteractiveTTY,
	NO_CHANGES_APPLIED,
	printMissingRequiredArgument,
	REVISION_FLAG,
	REVISION_HELP,
	REVISION_NOTE,
	readAuthor,
	readRevision,
} from "../../../app/cli/options.ts";
import { requireProjectRoot } from "../../../app/cli/project.ts";
import { reportRefusal } from "../../../app/cli/report-refusal.ts";
import type { TaskEditResult, TaskSelection } from "../../../app/devkit.ts";
import { Core } from "../../../app/index.ts";
import { AmbiguousIdError } from "../../../shared/entity-id.ts";
import { parseDelimitedStringList, toStringArray } from "../../../shared/list-values.ts";
import { formatValidStatuses, getCanonicalStatus, getValidStatuses } from "../../../shared/status.ts";
import { prepareCheckpoint } from "../../continuity/cli/continuity.ts";
import { DRAFT_PREFIX, isDraftId, normalizeId } from "../../settings/domain/prefix-config.ts";
import { canonicalPriority } from "../../settings/domain/priority-config.ts";
import { parsePositiveIndexList, processAcceptanceCriteriaOptions } from "../domain/task-builders.ts";
import { TaskCompletionConflict } from "../domain/task-completion.ts";
import { buildTaskUpdateInput } from "../domain/task-edit-builder.ts";
import { TaskAssignmentConflict, taskRevision } from "../domain/task-fields.ts";
import { formatVacatedIdCleanupMessage } from "../domain/task-links.ts";
import { canonicalTaskId, LOCAL_TASK_LOOKUP_HINT } from "../domain/task-path.ts";
import type { TaskEditArgs } from "../types/task-edit-args.ts";
import type { Task, TaskUpdateInput } from "../types/tasks.ts";
import { findPerTaskOnlyFlag, hasEditFieldFlags } from "./edit-options.ts";
import { pickTaskForEditWizard, runTaskEditWizard } from "./task-wizard.ts";

function formatTaskEditError(error: unknown, taskId: string, commandKind = "task"): string {
	const message = error instanceof Error ? error.message : String(error);
	if (
		message.startsWith("Malformed Acceptance Criteria markers:") ||
		message.startsWith("Malformed Definition of Done markers:")
	) {
		return `${message}\nRun 'devkit ${commandKind} view ${taskId} --plain' to locate the ${commandKind} file, repair or remove the malformed marker block in that Markdown file, then rerun the edit.`;
	}
	if (message.startsWith("Invalid index:")) {
		return `${message} Try 'devkit ${commandKind} edit ${taskId} --help' for index options.`;
	}
	if (
		message.includes(" not found") &&
		(message.startsWith("Acceptance criterion ") || message.startsWith("Definition of Done item "))
	) {
		return `${message}\nRun 'devkit ${commandKind} view ${taskId} --plain' to inspect indexes, or 'devkit ${commandKind} edit ${taskId} --help' for edit options.`;
	}
	return message;
}

/** Warns about task files that make the output incomplete or ambiguous. True and exit code 1 only for duplicate IDs. */
export const FORCE_COMPLETION_HELP =
	"allow the final status with unchecked acceptance criteria or Definition of Done items, leaving them unchecked";

export async function saveTaskWizard<T>(save: (force: boolean) => Promise<T>): Promise<T | undefined> {
	try {
		return await save(false);
	} catch (error) {
		if (!(error instanceof TaskCompletionConflict)) throw error;
		if ((await clack.confirm({ message: error.prompt, initialValue: false })) !== true) {
			clack.cancel(NO_CHANGES_APPLIED);
			return;
		}
		return save(true);
	}
}

function printTaskUpdate(label: string, previousId: string, result: TaskEditResult) {
	console.log(`Updated ${label.toLowerCase()} ${result.task.id}`);
	console.log(`Revision: ${taskRevision(result.task)}`);
	const message = formatVacatedIdCleanupMessage(previousId, result);
	if (message) console.log(message);
}

type EditCommandTarget = {
	label: string;
	pluralLabel: string;
	statuses: (core: Core) => Promise<string[]>;
	resolve: (core: Core, idOrSelectedPath: string, status?: string) => Promise<Task | null>;
	listCandidates: (core: Core) => Promise<Task[]>;
	selectionValue: (candidate: Task) => string;
	prepare?: (core: Core, id: string) => Promise<TaskSelection | null>;
	update: (core: Core, existing: Task, input: TaskUpdateInput, selection?: TaskSelection) => Promise<TaskEditResult>;
	notFoundMessage: (id: string) => string;
};

export const taskEditTarget: EditCommandTarget = {
	label: "Task",
	pluralLabel: "tasks",
	statuses: async (core) => [...(await getValidStatuses(core)), "Draft"],
	resolve: (core, id, status) => (status && isDraftId(id) ? draftEditTarget.resolve(core, id) : core.getTask(id)),
	listCandidates: (core) => core.queryTasks(),
	selectionValue: (candidate) => candidate.id,
	prepare: (core, id) => core.prepareTaskEdit(id),
	update: (core, existing, input, selection) => core.editTaskOrDraft(selection ?? existing.id, input),
	notFoundMessage: (id) => `Task ${id} not found. ${LOCAL_TASK_LOOKUP_HINT}`,
};

export const draftEditTarget: EditCommandTarget = {
	label: "Draft",
	pluralLabel: "drafts",
	statuses: async () => ["Draft"],
	async resolve(core, idOrSelectedPath) {
		// The single resolution authority for every draft entry point: direct ids go through the
		// id resolver; wizard selections arrive as the selected row's file path and are validated
		// against that exact file. Path-form handles re-resolve through the id authority so a
		// duplicate numeric identity can never bypass ambiguity detection.
		if (isAbsolute(idOrSelectedPath)) {
			const draftsDir = core.fs.draftsDir;
			if (dirname(idOrSelectedPath) !== draftsDir) {
				throw new Error(
					`Invalid draft id: ${idOrSelectedPath}. Use a draft id (for example DRAFT-1), or pick the draft through 'devkit draft edit'.`,
				);
			}
			const direct = await core.fs.draftReferenceFromPath(idOrSelectedPath);
			const resolved = await core.fs.resolveDraftReference(direct.canonicalId);
			if (!resolved || resolved.filePath !== idOrSelectedPath) {
				throw new AmbiguousIdError(
					"Draft",
					normalizeId(direct.canonicalId, DRAFT_PREFIX),
					[idOrSelectedPath],
					"Rename one file to a distinct numeric id, then make its frontmatter agree.",
				);
			}
			return { ...resolved.task, id: resolved.canonicalId, filePath: resolved.filePath };
		}
		const reference = await core.fs.resolveDraftReference(idOrSelectedPath);
		return reference ? { ...reference.task, id: reference.canonicalId, filePath: reference.filePath } : null;
	},
	listCandidates: (core) => core.fs.listHealthyDrafts(),
	selectionValue: (candidate) => candidate.filePath ?? candidate.id,
	update: async (core, existing, input) => {
		if (!existing.filePath) {
			throw new Error(`Cannot update draft ${existing.id} without its file path.`);
		}
		const task = await core.updateDraftFromInput({ filePath: existing.filePath, canonicalId: existing.id }, input);
		return { task, cleanedRecordIds: [], notCleaned: [] };
	},
	notFoundMessage: (id) => `Draft ${id} not found.`,
};

/**
 * Share rejection output across task and draft edits. performEdit must write through target.update
 * and report failures by throwing or setting exitCode, so this wrapper can finish the message.
 * A successful update or changed file suppresses it, including saves followed by commit failure.
 * Reads outside core's lock can observe another writer and conservatively suppress the sentence.
 */
export async function runEditCommand(
	target: EditCommandTarget,
	requestedIds: string[] | undefined,
	options: OptionValues,
) {
	const read = (filePath: string | undefined) => (filePath ? readFile(filePath).catch(() => null) : null);
	let changesMayBeApplied = false;
	const trackedTarget: EditCommandTarget = {
		...target,
		async update(core, existing, input, selection) {
			const before = await read(existing.filePath);
			try {
				const updated = await target.update(core, existing, input, selection);
				changesMayBeApplied = true;
				return updated;
			} catch (error) {
				const after = await read(existing.filePath);
				// A file that cannot be read counts as changed, so the sentence is never a guess.
				if (!before || !after || !before.equals(after)) {
					changesMayBeApplied = true;
				}
				throw error;
			}
		},
	};

	try {
		await performEdit(trackedTarget, requestedIds, options);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
	if (process.exitCode && !changesMayBeApplied) {
		console.error(NO_CHANGES_APPLIED);
	}
}

/** --check-ac and --check-dod take repeated flags and comma-separated numbers, as a refused completion prints them. */
function parseCheckedItems(value: unknown): number[] {
	return parsePositiveIndexList(toStringArray(value).flatMap((entry) => entry.split(",")));
}

async function performEdit(target: EditCommandTarget, requestedIds: string[] | undefined, options: OptionValues) {
	// Listing the same task twice is a slip, not a request to edit it twice, so identities that
	// compare equal collapse to the first spelling the user typed. Canonical identity keeps a bare
	// number on the default prefix, so "7" cannot swallow an explicit "JIRA-7".
	const taskIds: string[] = [];
	for (const value of requestedIds ?? []) {
		const trimmed = String(value).trim();
		if (!trimmed) continue;
		if (taskIds.some((seen) => canonicalTaskId(seen) === canonicalTaskId(trimmed))) continue;
		taskIds.push(trimmed);
	}
	const taskId = taskIds[0];
	if (options.checkpoint !== undefined && (taskIds.length !== 1 || !options.status)) {
		throw new Error("--checkpoint requires one Task and an explicit active status.");
	}
	const changesAssignment = options.assignee !== undefined || options.clearAssignees;
	if (options.takeOver !== undefined && (taskIds.length !== 1 || !changesAssignment)) {
		console.error("--take-over requires one task and either --assignee or --clear-assignees.");
		process.exitCode = 1;
		return;
	}
	if (options.revision !== undefined && taskIds.length !== 1) {
		console.error(
			`--revision requires one ${target.label.toLowerCase()}, because every ${target.label.toLowerCase()} has its own revision.`,
		);
		process.exitCode = 1;
		return;
	}
	const shouldUseWizard = hasInteractiveTTY && !hasEditFieldFlags(options);
	if (!shouldUseWizard && !taskId) {
		printMissingRequiredArgument("taskId");
		return;
	}

	if (taskIds.length > 1) {
		// These two guards run whether or not a terminal is attached: a batch means the same value is
		// written to every listed task, so a batch the CLI cannot apply must fail the same way in a
		// script and in a terminal rather than quietly becoming a wizard over the first ID.
		// --plain only chooses an output shape, so it never counts as a change to apply.
		if (!hasEditFieldFlags({ ...options, plain: undefined })) {
			console.error(
				`Cannot edit ${taskIds.length} ${target.pluralLabel} without any field flag. Pass the change to apply to every ${target.label.toLowerCase()}, for example --status "In Progress", or edit one ${target.label.toLowerCase()} at a time to use the interactive editor.`,
			);
			process.exitCode = 1;
			return;
		}
		const perTaskFlagError = findPerTaskOnlyFlag(options);
		if (perTaskFlagError) {
			console.error(perTaskFlagError);
			process.exitCode = 1;
			return;
		}
	}

	const cwd = await requireProjectRoot();
	const core = new Core(cwd);

	if (shouldUseWizard) {
		let selectedTaskId = taskId?.trim() || undefined;
		if (!selectedTaskId) {
			const candidates = await target.listCandidates(core);
			const taskOptions = candidates.map((candidate) => ({
				id: candidate.id,
				title: candidate.title,
				value: target.selectionValue(candidate),
			}));
			if (taskOptions.length === 0) {
				console.log(`No ${target.pluralLabel} found.`);
				return;
			}
			selectedTaskId = await pickTaskForEditWizard({ tasks: taskOptions });
			if (!selectedTaskId) {
				clack.cancel(`${target.label} edit cancelled.`);
				return;
			}
		}

		const existingTaskForWizard = await target.resolve(core, selectedTaskId);
		if (!existingTaskForWizard) {
			console.error(target.notFoundMessage(selectedTaskId));
			process.exitCode = 1;
			return;
		}

		const statuses = await target.statuses(core);
		const config = await core.fs.loadConfig();
		const wizardInput = await runTaskEditWizard({
			task: existingTaskForWizard,
			statuses,
			priorities: config?.priorities,
			types: config?.types,
		});
		if (!wizardInput) {
			clack.cancel(`${target.label} edit cancelled.`);
			return;
		}

		try {
			const save = (force: boolean) =>
				target.update(core, existingTaskForWizard, { ...wizardInput, force, expectedRevision: options.revision });
			let updatedTask: TaskEditResult | undefined;
			try {
				updatedTask = await saveTaskWizard(save);
			} catch (error) {
				if (!(error instanceof TaskAssignmentConflict)) throw error;
				const answer = await clack.confirm({ message: error.prompt, initialValue: false });
				if (answer !== true) {
					clack.cancel(NO_CHANGES_APPLIED);
					return;
				}
				wizardInput.takeOver = error.revision;
				updatedTask = await saveTaskWizard(save);
			}
			if (updatedTask) printTaskUpdate(target.label, existingTaskForWizard.id, updatedTask);
		} catch (error) {
			console.error(formatTaskEditError(error, existingTaskForWizard.id, target.label.toLowerCase()));
			process.exitCode = 1;
		}
		return;
	}

	// Resolve every listed ID first so an unresolvable or ambiguous ID is reported as its own failure
	// instead of aborting the tasks that did resolve. A single ID keeps the original one-error output.
	// Only a single non-interactive edit can carry its scan straight through to the lock.
	let selection: TaskSelection | undefined;
	const resolvedTasks: Task[] = [];
	const editFailures: Array<{ taskId: string; message: string }> = [];
	for (const requestedId of taskIds) {
		try {
			const prepare = taskIds.length === 1 && !isDraftId(requestedId) ? target.prepare : undefined;
			if (prepare) selection = (await prepare(core, requestedId)) ?? undefined;
			const loaded = prepare ? selection?.task : await target.resolve(core, requestedId, options.status);
			// Under a custom prefix, a bare number is an alias the pre-resolution dedup cannot see
			// ("7" and "BACK-7"), so the resolved identity is the last line of defense against
			// editing the same task twice.
			if (loaded && resolvedTasks.some((seen) => seen.id === loaded.id)) continue;
			if (loaded) resolvedTasks.push(loaded);
			else editFailures.push({ taskId: requestedId, message: target.notFoundMessage(requestedId) });
		} catch (error) {
			editFailures.push({
				taskId: requestedId,
				message: formatTaskEditError(error, requestedId, target.label.toLowerCase()),
			});
		}
	}

	const existingTask = resolvedTasks[0];
	if (!existingTask) {
		for (const failure of editFailures) {
			console.error(failure.message);
		}
		process.exitCode = 1;
		return;
	}

	let canonicalStatus: string | undefined;
	if (options.status) {
		const validStatuses = await target.statuses(core);
		const canonical = await getCanonicalStatus(String(options.status), core, validStatuses);
		if (!canonical) {
			console.error(`Invalid status: ${options.status}. Valid statuses are: ${formatValidStatuses(validStatuses)}`);
			process.exitCode = 1;
			return;
		}
		canonicalStatus = canonical;
	}

	let normalizedPriority: string | undefined;
	if (options.priority) {
		const priority = await reportRefusal(async () =>
			canonicalPriority(String(options.priority), await core.fs.loadConfig()),
		);
		if (!priority) {
			return;
		}
		normalizedPriority = priority;
	}

	let ordinalValue: number | undefined;
	if (options.ordinal !== undefined) {
		const parsed = Number(options.ordinal);
		if (Number.isNaN(parsed) || parsed < 0) {
			console.error(`Invalid ordinal: ${options.ordinal}. Must be a non-negative number.`);
			process.exitCode = 1;
			return;
		}
		ordinalValue = parsed;
	}

	if (options.milestone !== undefined && options.clearMilestone) {
		console.error("Cannot use --milestone and --clear-milestone together.");
		process.exitCode = 1;
		return;
	}
	if (options.dueDate !== undefined && options.clearDueDate) {
		console.error("Cannot use --due-date and --clear-due-date together.");
		process.exitCode = 1;
		return;
	}

	let removeCriteria: number[] | undefined;
	let checkCriteria: number[] | undefined;
	let uncheckCriteria: number[] | undefined;
	let removeDod: number[] | undefined;
	let checkDod: number[] | undefined;
	let uncheckDod: number[] | undefined;

	try {
		const removes = parsePositiveIndexList(options.removeAc);
		if (removes.length > 0) {
			removeCriteria = removes;
		}
		const checks = parseCheckedItems(options.checkAc);
		if (checks.length > 0) {
			checkCriteria = checks;
		}
		const unchecks = parsePositiveIndexList(options.uncheckAc);
		if (unchecks.length > 0) {
			uncheckCriteria = unchecks;
		}
		const dodRemoves = parsePositiveIndexList(options.removeDod);
		if (dodRemoves.length > 0) {
			removeDod = dodRemoves;
		}
		const dodChecks = parseCheckedItems(options.checkDod);
		if (dodChecks.length > 0) {
			checkDod = dodChecks;
		}
		const dodUnchecks = parsePositiveIndexList(options.uncheckDod);
		if (dodUnchecks.length > 0) {
			uncheckDod = dodUnchecks;
		}
	} catch (error) {
		console.error(formatTaskEditError(error, existingTask.id, target.label.toLowerCase()));
		process.exitCode = 1;
		return;
	}

	const labelValues = parseDelimitedStringList(options.label);
	const addLabelValues = parseDelimitedStringList(options.addLabel) ?? [];
	const removeLabelValues = parseDelimitedStringList(options.removeLabel) ?? [];
	const assigneeValues = parseDelimitedStringList(options.assignee);
	const acceptanceAdditions = processAcceptanceCriteriaOptions({ ac: options.ac });
	const acceptanceReplacement = processAcceptanceCriteriaOptions({
		acceptanceCriteria: options.acceptanceCriteria,
	});
	const definitionOfDoneAdditions = toStringArray(options.dod);

	const dependencyValues = parseDelimitedStringList([
		...toStringArray(options.dependsOn),
		...toStringArray(options.dep),
	]);
	const addDependencyValues = parseDelimitedStringList(options.addDep) ?? [];
	const removeDependencyValues = parseDelimitedStringList(options.removeDep) ?? [];
	const normalizedReferences = parseDelimitedStringList(options.ref);
	const addReferenceValues = parseDelimitedStringList(options.addRef) ?? [];
	const removeReferenceValues = parseDelimitedStringList(options.removeRef) ?? [];
	const normalizedDocumentation = parseDelimitedStringList(options.doc);
	const addDocumentationValues = parseDelimitedStringList(options.addDoc) ?? [];
	const removeDocumentationValues = parseDelimitedStringList(options.removeDoc) ?? [];
	const normalizedDecisions = parseDelimitedStringList(options.decision);
	const addDecisionValues = parseDelimitedStringList(options.addDecision) ?? [];
	const removeDecisionValues = parseDelimitedStringList(options.removeDecision) ?? [];
	const normalizedModifiedFiles = parseDelimitedStringList(options.modifiedFile);
	const addModifiedFileValues = parseDelimitedStringList(options.addModifiedFile) ?? [];
	const removeModifiedFileValues = parseDelimitedStringList(options.removeModifiedFile) ?? [];

	const planAppendValues = toStringArray(options.appendPlan);
	const notesAppendValues = toStringArray(options.appendNotes);
	const commentsAppendValues = toStringArray(options.comment);
	const finalSummaryAppendValues = toStringArray(options.appendFinalSummary);

	const editArgs: TaskEditArgs = {};
	if (options.title) {
		editArgs.title = String(options.title);
	}
	const descriptionOption = options.description ?? options.desc;
	if (descriptionOption !== undefined) {
		editArgs.description = String(descriptionOption);
	}
	if (canonicalStatus) {
		editArgs.status = canonicalStatus;
	}
	if (normalizedPriority) {
		editArgs.priority = normalizedPriority;
	}
	if (options.type !== undefined) {
		editArgs.type = String(options.type);
	}
	if (ordinalValue !== undefined) {
		editArgs.ordinal = ordinalValue;
	}
	if ((options.clearSpecification || options.specification !== undefined) && !options.revision)
		throw new Error("Read the record and supply --revision to change its specification.");
	if (options.clearSpecification && options.specification !== undefined)
		throw new Error("Choose --specification or --clear-specification.");
	if (options.clearSpecification || options.specification !== undefined)
		editArgs.specification = options.clearSpecification ? null : options.specification;
	if (typeof options.milestone === "string") {
		editArgs.milestone = options.milestone;
	} else if (options.clearMilestone) {
		editArgs.milestone = null;
	}
	if (typeof options.dueDate === "string") {
		editArgs.dueDate = options.dueDate;
	} else if (options.clearDueDate) {
		editArgs.dueDate = null;
	}
	if (labelValues) {
		editArgs.labels = labelValues;
	} else if (options.clearLabels) {
		editArgs.labels = [];
	}
	if (addLabelValues.length > 0) {
		editArgs.addLabels = addLabelValues;
	}
	if (removeLabelValues.length > 0) {
		editArgs.removeLabels = removeLabelValues;
	}
	if (assigneeValues) {
		editArgs.assignee = assigneeValues;
	} else if (options.clearAssignees) {
		editArgs.assignee = [];
	}
	if (dependencyValues) {
		editArgs.dependencies = dependencyValues;
	} else if (options.clearDeps) {
		editArgs.dependencies = [];
	}
	if (addDependencyValues.length > 0) {
		editArgs.addDependencies = addDependencyValues;
	}
	if (removeDependencyValues.length > 0) {
		editArgs.removeDependencies = removeDependencyValues;
	}
	if (normalizedReferences) {
		editArgs.references = normalizedReferences;
	} else if (options.clearRefs) {
		editArgs.references = [];
	}
	if (addReferenceValues.length > 0) {
		editArgs.addReferences = addReferenceValues;
	}
	if (removeReferenceValues.length > 0) {
		editArgs.removeReferences = removeReferenceValues;
	}
	if (normalizedDocumentation) {
		editArgs.documentation = normalizedDocumentation;
	} else if (options.clearDocs) {
		editArgs.documentation = [];
	}
	if (addDocumentationValues.length > 0) {
		editArgs.addDocumentation = addDocumentationValues;
	}
	if (removeDocumentationValues.length > 0) {
		editArgs.removeDocumentation = removeDocumentationValues;
	}
	if (normalizedDecisions) {
		editArgs.decisions = normalizedDecisions;
	} else if (options.clearDecisions) {
		editArgs.decisions = [];
	}
	if (addDecisionValues.length > 0) {
		editArgs.addDecisions = addDecisionValues;
	}
	if (removeDecisionValues.length > 0) {
		editArgs.removeDecisions = removeDecisionValues;
	}
	if (normalizedModifiedFiles) {
		editArgs.modifiedFiles = normalizedModifiedFiles;
	} else if (options.clearModifiedFiles) {
		editArgs.modifiedFiles = [];
	}
	if (addModifiedFileValues.length > 0) {
		editArgs.addModifiedFiles = addModifiedFileValues;
	}
	if (removeModifiedFileValues.length > 0) {
		editArgs.removeModifiedFiles = removeModifiedFileValues;
	}
	if (typeof options.plan === "string") {
		editArgs.planSet = String(options.plan);
	}
	if (typeof options.notes === "string") {
		editArgs.notesSet = String(options.notes);
	}
	if (planAppendValues.length > 0) {
		editArgs.planAppend = planAppendValues;
	}
	if (notesAppendValues.length > 0) {
		editArgs.notesAppend = notesAppendValues;
	}
	if (commentsAppendValues.length > 0) {
		editArgs.commentsAppend = commentsAppendValues;
	}
	if (typeof options.author === "string") {
		editArgs.author = String(options.author);
	}
	if (typeof options.finalSummary === "string") {
		editArgs.finalSummary = String(options.finalSummary);
	}
	if (finalSummaryAppendValues.length > 0) {
		editArgs.finalSummaryAppend = finalSummaryAppendValues;
	}
	if (options.clearFinalSummary) {
		editArgs.finalSummaryClear = true;
	}
	if (options.clearAc) {
		editArgs.acceptanceCriteriaSet = [];
	} else if (options.acceptanceCriteria !== undefined) {
		editArgs.acceptanceCriteriaSet = acceptanceReplacement;
	}
	if (acceptanceAdditions.length > 0) {
		editArgs.acceptanceCriteriaAdd = acceptanceAdditions;
	}
	if (removeCriteria) {
		editArgs.acceptanceCriteriaRemove = removeCriteria;
	}
	if (checkCriteria) {
		editArgs.acceptanceCriteriaCheck = checkCriteria;
	}
	if (uncheckCriteria) {
		editArgs.acceptanceCriteriaUncheck = uncheckCriteria;
	}
	if (definitionOfDoneAdditions.length > 0) {
		editArgs.definitionOfDoneAdd = definitionOfDoneAdditions;
	}
	if (removeDod) {
		editArgs.definitionOfDoneRemove = removeDod;
	}
	if (checkDod) {
		editArgs.definitionOfDoneCheck = checkDod;
	}
	if (uncheckDod) {
		editArgs.definitionOfDoneUncheck = uncheckDod;
	}

	const edit = (task: Task) => {
		const input = {
			...buildTaskUpdateInput(editArgs),
			force: options.force,
			takeOver: options.takeOver,
			expectedRevision: options.revision,
		};
		return target.update(core, task, input, selection);
	};
	if (taskIds.length === 1) {
		const checkpoint =
			options.checkpoint === undefined
				? undefined
				: await prepareCheckpoint(core, options.checkpoint, options.status, existingTask);
		let updatedTask: TaskEditResult;
		try {
			updatedTask = await edit(existingTask);
		} catch (error) {
			console.error(formatTaskEditError(error, existingTask.id, target.label.toLowerCase()));
			process.exitCode = 1;
			return;
		}

		printTaskUpdate(target.label, existingTask.id, updatedTask);
		await checkpoint?.(updatedTask.task);
		return;
	}

	// A batch writes the same change to independent files, so one failure must not stop the rest.
	// The outcome of each task is the useful output here, so a batch reports it with the new revision
	// rather than repeating a full task body for every ID.
	for (const task of resolvedTasks) {
		try {
			const updated = await edit(task);
			printTaskUpdate(target.label, task.id, updated);
		} catch (error) {
			editFailures.push({ taskId: task.id, message: formatTaskEditError(error, task.id, target.label.toLowerCase()) });
		}
	}

	for (const failure of editFailures) {
		console.error(`Failed to update ${failure.taskId}: ${failure.message}`);
	}
	if (editFailures.length > 0) {
		process.exitCode = 1;
	}
}

/** Gives `task edit` and `draft edit` the field options they share and their error output. */
export function configureEditCommand(cmd: Command) {
	// Parser errors happen before the action can write, so they always get the sentence.
	cmd.configureOutput({ outputError: (text, write) => write(`${text}${NO_CHANGES_APPLIED}\n`) });
	return cmd
		.option(REVISION_FLAG, REVISION_HELP, readRevision)
		.optionsGroup("Core fields:")
		.option("-t, --title <title>", "set title (renames the Markdown file while keeping the ID)")
		.option("-d, --description <text>", "replace description")
		.option("--desc <text>", "alias for --description")
		.option("-s, --status <status>", "set status")
		.option("--priority <priority>", "set priority")
		.option("--type <type>", 'set task type (pass "" to clear)')
		.option(
			"-a, --assignee <assignees>",
			"replace all assignees with @names (comma-separated or repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--clear-assignees", "remove all assignees")
		.option("-m, --milestone <milestone>", "assign to an existing milestone by ID or title")
		.option("--specification <id>", "link an active specification in this owner")
		.option("--clear-specification", "unlink the specification, keeping the milestone")
		.option("--clear-milestone", "clear milestone assignment")
		.option("--due-date <date>", "set due date (YYYY-MM-DD)")
		.option("--clear-due-date", "clear due date")
		.option("--ordinal <number>", "set non-negative manual ordering value")
		.optionsGroup("Checklists:")
		.option("--ac <criteria>", "append a single-line acceptance criterion (repeatable)", createMultiValueAccumulator())
		.option(
			"--acceptance-criteria <criteria>",
			"replace all acceptance criteria (repeatable single lines; matching text keeps checks)",
			createMultiValueAccumulator(),
		)
		.option(
			"--check-ac <index>",
			"check acceptance criteria by 1-based index (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option(
			"--uncheck-ac <index>",
			"uncheck acceptance criterion by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-ac <index>",
			"remove acceptance criterion by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--clear-ac", "remove all acceptance criteria")
		.option(
			"--dod <item>",
			"append one single-line Definition of Done item (repeat --dod for each item)",
			createMultiValueAccumulator(),
		)
		.option(
			"--check-dod <index>",
			"check Definition of Done items by 1-based index (repeatable or comma-separated)",
			createMultiValueAccumulator(),
		)
		.option(
			"--uncheck-dod <index>",
			"uncheck Definition of Done item by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.option(
			"--remove-dod <index>",
			"remove Definition of Done item by 1-based index (repeatable)",
			createMultiValueAccumulator(),
		)
		.optionsGroup("Plan, notes, and summary:")
		.option("--plan <text>", "replace implementation plan")
		.option("--append-plan <text>", "append to implementation plan (repeatable)", createMultiValueAccumulator())
		.option("--notes <text>", "replace implementation notes")
		.option("--append-notes <text>", "append to implementation notes (repeatable)", createMultiValueAccumulator())
		.option("--final-summary <text>", "replace final summary")
		.option("--append-final-summary <text>", "append to final summary (repeatable)", createMultiValueAccumulator())
		.option("--clear-final-summary", "remove final summary")
		.option(
			"--comment <text>",
			"append a comment (standalone '---' lines are reserved; repeatable)",
			createMultiValueAccumulator(),
		)
		.option("--author <name>", "self-reported author for comments and workflow changes", readAuthor)
		.option(
			"--modified-file <path>",
			"replace the complete list of changed project-relative paths",
			createMultiValueAccumulator(),
		)
		.option(
			"--add-modified-file <path>",
			"add a changed project-relative path, keeping the recorded ones",
			createMultiValueAccumulator(),
		)
		.option("--remove-modified-file <path>", "remove specific changed paths", createMultiValueAccumulator())
		.option("--clear-modified-files", "remove all changed paths")
		.optionsGroup("Labels and links:")
		.option("-l, --label <labels>", "replace all labels", createMultiValueAccumulator())
		.option("--add-label <labels>", "add labels without replacing others", createMultiValueAccumulator())
		.option("--remove-label <labels>", "remove specific labels", createMultiValueAccumulator())
		.option("--clear-labels", "remove all labels")
		.option("--dep <taskIds>", "replace dependencies with tasks in the same project", createMultiValueAccumulator())
		.option("--depends-on <taskIds>", "alias for --dep", createMultiValueAccumulator())
		.option("--add-dep <taskIds>", "add dependencies without replacing others", createMultiValueAccumulator())
		.option("--remove-dep <taskIds>", "remove specific dependencies", createMultiValueAccumulator())
		.option("--clear-deps", "remove all dependencies")
		.option("--ref <reference>", "replace all references", createMultiValueAccumulator())
		.option(
			"--add-ref <reference>",
			"add a URL, path, architecture element ID or flow ID",
			createMultiValueAccumulator(),
		)
		.option("--remove-ref <reference>", "remove specific references", createMultiValueAccumulator())
		.option("--clear-refs", "remove all references")
		.option("--doc <documentation>", "replace all documentation links", createMultiValueAccumulator())
		.option("--add-doc <documentation>", "add a documentation ID, URL, or path", createMultiValueAccumulator())
		.option("--remove-doc <documentation>", "remove specific documentation links", createMultiValueAccumulator())
		.option("--clear-docs", "remove all documentation links")
		.option("--decision <decisions>", "replace all governing decision IDs", createMultiValueAccumulator())
		.option(
			"--add-decision <decisions>",
			"add IDs of project decisions that govern this work",
			createMultiValueAccumulator(),
		)
		.option("--remove-decision <decisions>", "remove specific governing decision IDs", createMultiValueAccumulator())
		.option("--clear-decisions", "remove all governing decision IDs")
		.optionsGroup("Output:")
		.option("--plain", "print plain text confirmation (default)");
}

export const TASK_REVISION_NOTE = `${REVISION_NOTE} --append-notes and --comment do not need it.`;

/** The list flag rule as task edit and draft edit help states it. */
export const EDIT_LIST_MUTATION_NOTE =
	"Lists take comma-separated values or repeated flags. A plain flag (--label, --dep, --ref, --doc, --decision, --modified-file) replaces the whole list. Use --add-* or --remove-* for individual entries. Use --clear-* to empty a list. A blank list value rejects the entire edit. Do not mix replacement, clearing and incremental changes for the same list. Use -a to replace assignees or --clear-assignees to remove everyone. Checklists append with --ac and --dod and use 1-based indices. Use --acceptance-criteria to replace all criteria or --clear-ac to remove them. Comments are append-only with --comment.";
