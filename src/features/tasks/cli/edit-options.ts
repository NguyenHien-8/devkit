import { parseDelimitedStringList, toStringArray } from "../../../shared/list-values.ts";

export function hasCreateFieldFlags(options: Record<string, unknown>): boolean {
	return Boolean(
		options.description !== undefined ||
			options.author !== undefined ||
			options.desc !== undefined ||
			options.assignee !== undefined ||
			options.status !== undefined ||
			options.force !== undefined ||
			options.label !== undefined ||
			options.labels !== undefined ||
			options.priority !== undefined ||
			options.type !== undefined ||
			options.ordinal !== undefined ||
			options.specification !== undefined ||
			options.milestone !== undefined ||
			options.dueDate !== undefined ||
			options.plain ||
			options.ac !== undefined ||
			options.acceptanceCriteria !== undefined ||
			options.dod !== undefined ||
			options.dodDefaults === false ||
			options.plan !== undefined ||
			options.notes !== undefined ||
			options.finalSummary !== undefined ||
			options.draft ||
			options.parent !== undefined ||
			options.dependsOn !== undefined ||
			options.dep !== undefined ||
			options.ref !== undefined ||
			options.doc !== undefined ||
			options.decision !== undefined ||
			options.modifiedFile !== undefined,
	);
}

export function hasEditFieldFlags(options: Record<string, unknown>): boolean {
	return Boolean(
		options.title !== undefined ||
			options.description !== undefined ||
			options.desc !== undefined ||
			options.assignee !== undefined ||
			options.clearAssignees ||
			options.status !== undefined ||
			options.force !== undefined ||
			options.label !== undefined ||
			options.priority !== undefined ||
			options.type !== undefined ||
			options.ordinal !== undefined ||
			options.specification !== undefined ||
			options.milestone !== undefined ||
			options.clearSpecification ||
			options.clearMilestone ||
			options.dueDate !== undefined ||
			options.clearDueDate ||
			options.clearLabels ||
			options.plain ||
			options.addLabel !== undefined ||
			options.removeLabel !== undefined ||
			options.ac !== undefined ||
			options.clearAc ||
			options.dod !== undefined ||
			options.removeAc !== undefined ||
			options.removeDod !== undefined ||
			options.checkAc !== undefined ||
			options.checkDod !== undefined ||
			options.uncheckAc !== undefined ||
			options.uncheckDod !== undefined ||
			options.acceptanceCriteria !== undefined ||
			options.plan !== undefined ||
			options.notes !== undefined ||
			options.comment !== undefined ||
			options.author !== undefined ||
			options.finalSummary !== undefined ||
			options.appendPlan !== undefined ||
			options.appendNotes !== undefined ||
			options.appendFinalSummary !== undefined ||
			options.clearFinalSummary ||
			options.dependsOn !== undefined ||
			options.dep !== undefined ||
			options.addDep !== undefined ||
			options.removeDep !== undefined ||
			options.clearDeps ||
			options.ref !== undefined ||
			options.addRef !== undefined ||
			options.removeRef !== undefined ||
			options.clearRefs ||
			options.doc !== undefined ||
			options.addDoc !== undefined ||
			options.removeDoc !== undefined ||
			options.clearDocs ||
			options.decision !== undefined ||
			options.addDecision !== undefined ||
			options.removeDecision !== undefined ||
			options.clearDecisions ||
			options.modifiedFile !== undefined ||
			options.addModifiedFile !== undefined ||
			options.removeModifiedFile !== undefined ||
			options.clearModifiedFiles,
	);
}

/** A command-line flag and the Commander option key that holds its value. */
type CliFlag = { option: string; flag: string };

/**
 * Flags whose value cannot mean the same thing across a batch. A title, a body section, or a
 * 1-based checklist index belongs to one task, so `task edit` rejects them once the user passes
 * more than one task ID rather than writing the same value over every task.
 */
const PER_TASK_ONLY_EDIT_FLAGS: ReadonlyArray<CliFlag> = [
	{ option: "title", flag: "--title" },
	{ option: "description", flag: "--description" },
	{ option: "desc", flag: "--desc" },
	{ option: "plan", flag: "--plan" },
	{ option: "appendPlan", flag: "--append-plan" },
	{ option: "notes", flag: "--notes" },
	{ option: "appendNotes", flag: "--append-notes" },
	{ option: "finalSummary", flag: "--final-summary" },
	{ option: "appendFinalSummary", flag: "--append-final-summary" },
	{ option: "clearFinalSummary", flag: "--clear-final-summary" },
	{ option: "comment", flag: "--comment" },
	{ option: "ordinal", flag: "--ordinal" },
	{ option: "modifiedFile", flag: "--modified-file" },
	{ option: "addModifiedFile", flag: "--add-modified-file" },
	{ option: "removeModifiedFile", flag: "--remove-modified-file" },
	{ option: "clearModifiedFiles", flag: "--clear-modified-files" },
	{ option: "removeAc", flag: "--remove-ac" },
	{ option: "checkAc", flag: "--check-ac" },
	{ option: "uncheckAc", flag: "--uncheck-ac" },
	{ option: "removeDod", flag: "--remove-dod" },
	{ option: "checkDod", flag: "--check-dod" },
	{ option: "uncheckDod", flag: "--uncheck-dod" },
	// Acceptance criteria and Definition of Done are task-specific body sections like the plan and
	// notes above: replacing, clearing, or adding to them across a batch erases or duplicates
	// content that differs per task.
	{ option: "acceptanceCriteria", flag: "--acceptance-criteria" },
	{ option: "clearAc", flag: "--clear-ac" },
	{ option: "ac", flag: "--ac" },
	{ option: "dod", flag: "--dod" },
];

export function findPerTaskOnlyFlag(options: Record<string, unknown>): string | null {
	for (const { option, flag } of PER_TASK_ONLY_EDIT_FLAGS) {
		if (options[option] !== undefined) {
			return `Cannot use ${flag} with more than one task ID. ${flag} applies to one task only. Run devkit task edit once per task.`;
		}
	}
	return null;
}

/** Check each occurrence before merging repeated flags, so a valid value cannot hide a blank one. */
export function validateListValues(
	values: unknown,
	flag: string,
	subject: string,
	clearFlag?: string,
): string | undefined {
	if (toStringArray(values).every((value) => parseDelimitedStringList(value) !== undefined)) return;
	const guidance = clearFlag
		? `Use ${clearFlag} to remove all ${subject}.`
		: `Omit the flag to leave ${subject} unset.`;
	return `Cannot use an empty value with ${flag}. ${guidance}`;
}

/** Task, draft and document edits have the same label flags and conflict messages. */
export function validateLabelEdit(options: Record<string, unknown>): string | undefined {
	const { label, addLabel, removeLabel, clearLabels } = options;
	const incremental = addLabel !== undefined || removeLabel !== undefined;
	if (clearLabels && (label !== undefined || incremental)) {
		return "Cannot combine --clear-labels with --label, --add-label, or --remove-label. Use --clear-labels by itself, or --label a,b for the final full label set.";
	}
	if (label !== undefined && incremental) {
		return "Cannot combine --label with --add-label or --remove-label. Use --label a,b for the final full label set, or use add/remove flags without --label.";
	}
	return (
		validateListValues(label, "--label", "labels", "--clear-labels") ??
		validateListValues(addLabel, "--add-label", "labels", "--clear-labels") ??
		validateListValues(removeLabel, "--remove-label", "labels", "--clear-labels")
	);
}

/** Commas belong to the checklist text. Each repeated flag must supply a nonblank item. */
function validateChecklistEdit(options: Record<string, unknown>): string | undefined {
	const hasBlankItem = (value: unknown) => toStringArray(value).some((item) => !item.trim());
	if (hasBlankItem(options.acceptanceCriteria) || hasBlankItem(options.ac)) {
		return "Acceptance criteria cannot be blank. Use --clear-ac to remove all acceptance criteria.";
	}
	if (hasBlankItem(options.dod)) return "Supply a nonblank checklist item with --dod or omit the flag.";

	const incremental =
		options.ac !== undefined ||
		options.removeAc !== undefined ||
		options.checkAc !== undefined ||
		options.uncheckAc !== undefined;
	if (options.clearAc && (options.acceptanceCriteria !== undefined || incremental)) {
		return "Cannot combine --clear-ac with --acceptance-criteria, --ac, --remove-ac, --check-ac, or --uncheck-ac. Use --clear-ac by itself.";
	}
	if (options.acceptanceCriteria !== undefined && incremental) {
		return "Cannot combine --acceptance-criteria with --ac, --remove-ac, --check-ac, or --uncheck-ac. Use replacement by itself, or use only incremental operations.";
	}
	return undefined;
}

/** Task and draft lists with replacement, add, remove and clear flags. Labels also apply to documents
 * and share their checks in validateLabelEdit. Assignees support only replacement and clearing. */
const TASK_LIST_FIELDS: ReadonlyArray<{
	/** Plural name in messages, as in "remove all references". */
	subject: string;
	/** Singular name in messages, as in "the final full reference set". */
	itemName: string;
	set: ReadonlyArray<CliFlag>;
	add: CliFlag;
	remove: CliFlag;
	clear: CliFlag;
}> = [
	{
		subject: "task dependencies",
		itemName: "dependency",
		set: [
			{ option: "dependsOn", flag: "--depends-on" },
			{ option: "dep", flag: "--dep" },
		],
		add: { option: "addDep", flag: "--add-dep" },
		remove: { option: "removeDep", flag: "--remove-dep" },
		clear: { option: "clearDeps", flag: "--clear-deps" },
	},
	{
		subject: "references",
		itemName: "reference",
		set: [{ option: "ref", flag: "--ref" }],
		add: { option: "addRef", flag: "--add-ref" },
		remove: { option: "removeRef", flag: "--remove-ref" },
		clear: { option: "clearRefs", flag: "--clear-refs" },
	},
	{
		subject: "documentation",
		itemName: "documentation",
		set: [{ option: "doc", flag: "--doc" }],
		add: { option: "addDoc", flag: "--add-doc" },
		remove: { option: "removeDoc", flag: "--remove-doc" },
		clear: { option: "clearDocs", flag: "--clear-docs" },
	},
	{
		subject: "decisions",
		itemName: "decision",
		set: [{ option: "decision", flag: "--decision" }],
		add: { option: "addDecision", flag: "--add-decision" },
		remove: { option: "removeDecision", flag: "--remove-decision" },
		clear: { option: "clearDecisions", flag: "--clear-decisions" },
	},
	{
		subject: "modified files",
		itemName: "modified file",
		set: [{ option: "modifiedFile", flag: "--modified-file" }],
		add: { option: "addModifiedFile", flag: "--add-modified-file" },
		remove: { option: "removeModifiedFile", flag: "--remove-modified-file" },
		clear: { option: "clearModifiedFiles", flag: "--clear-modified-files" },
	},
];

export function validateTaskListFlags(options: Record<string, unknown>, mode: "create" | "edit"): string | undefined {
	if (mode === "edit") {
		if (options.clearAssignees && options.assignee !== undefined) {
			return "Cannot combine --clear-assignees with --assignee. Use --clear-assignees by itself.";
		}
		const error =
			validateLabelEdit(options) ??
			validateChecklistEdit(options) ??
			validateListValues(options.assignee, "--assignee", "assignees", "--clear-assignees");
		if (error) return error;
	}

	for (const field of TASK_LIST_FIELDS) {
		const flags = mode === "create" ? field.set : [...field.set, field.add, field.remove];
		const clearFlag = mode === "edit" ? field.clear.flag : undefined;
		for (const { option, flag } of flags) {
			if (options[option] === undefined) continue;
			if (clearFlag && options[field.clear.option]) {
				return `Cannot combine ${clearFlag} with ${flag}. Use ${clearFlag} by itself.`;
			}
			const error = validateListValues(options[option], flag, field.subject, clearFlag);
			if (error) return error;
		}

		const replaceFlag = field.set.find(({ option }) => options[option] !== undefined)?.flag;
		const addsOrRemoves = options[field.add.option] !== undefined || options[field.remove.option] !== undefined;
		if (replaceFlag && addsOrRemoves) {
			return `Cannot combine ${replaceFlag} with ${field.add.flag} or ${field.remove.flag}. Use ${replaceFlag} a,b for the final full ${field.itemName} set, or use add/remove flags without ${replaceFlag}.`;
		}
	}
	return undefined;
}
