import type { Core } from "../../../app/devkit.ts";
import type { TaskCorpusSnapshot } from "../../../infrastructure/cache/content-store.ts";
import {
	assertSectionInputHasNoMarkerLines,
	assertValidChecklistMarks,
} from "../../../infrastructure/markdown/structured-sections.ts";
import { type TaskMarkdownCheckboxUpdate, toggleMarkdownCheckbox } from "../../../infrastructure/markdown/task-list.ts";
import { normalizeStringList, parseDelimitedStringList } from "../../../shared/list-values.ts";
import { formatUtcTimestamp } from "../../../shared/utc-timestamp.ts";
import {
	milestoneKey,
	requireMilestoneId,
	UnknownMilestoneError,
} from "../../milestones/domain/milestone-lifecycle.ts";
import { assignSpecification } from "../../planning/services/links.ts";
import { normalizeDecisionReferenceList } from "../../records/domain/record-links.ts";
import { formatValidPriorityValues, resolvePriorityValue } from "../../settings/domain/priority-config.ts";
import { normalizeAcceptanceCriterionText, normalizeChecklistText } from "../domain/acceptance-criteria.ts";
import { normalizeDueDate } from "../domain/due-date.ts";
import { stringArraysEqual, validateDependencies } from "../domain/task-builders.ts";
import { commentInputError } from "../domain/task-comment.ts";
import { LOCAL_TASK_LOOKUP_HINT, taskIdsEqual } from "../domain/task-path.ts";
import { formatValidTaskTypeValues, resolveTaskTypeValue } from "../domain/task-type-config.ts";
import type { AcceptanceCriterion, Task, TaskCommentInput, TaskUpdateInput } from "../types/tasks.ts";

function formatAvailableIndexHint(items: AcceptanceCriterion[], emptyMessage: string): string {
	if (items.length === 0) {
		return emptyMessage;
	}
	const indexes = items.map((item) => item.index).sort((a, b) => a - b);
	const first = indexes[0] ?? 1;
	const last = indexes[indexes.length - 1] ?? first;
	const range = first === last ? `#${first}` : `#${first}-#${last}`;
	return `Available indexes: ${range}.`;
}

export function editsTaskLinks(input: TaskUpdateInput): boolean {
	return Boolean(
		input.milestone !== undefined ||
			input.specification !== undefined ||
			input.dependencies !== undefined ||
			input.addDependencies?.length ||
			input.removeDependencies?.length ||
			input.references !== undefined ||
			input.addReferences?.length ||
			input.removeReferences?.length,
	);
}

/** True when the edit names a dependency that the task does not have yet, because only a new one can close a cycle.
 * The browser and the terminal editor send the whole list, so an edit that removes one entry still names the others.
 * An ID in another spelling counts as new. */
export function addsDependencies(input: TaskUpdateInput, storedDependencies: string[]): boolean {
	const requested = [...(input.dependencies ?? []), ...(input.addDependencies ?? [])];
	return requested.some((id) => !storedDependencies.includes(id));
}

// Incremental operations use the visible list. Only an actual change
// should copy those labels into this checkout or advance its timestamp.
function withLabelEdits(input: TaskUpdateInput, visible: Task): TaskUpdateInput {
	if (!input.addLabels?.length && !input.removeLabels?.length) return input;
	const labels = input.labels === undefined ? [...visible.labels] : (normalizeStringList(input.labels) ?? []);
	const seen = new Set(labels.map((label) => label.toLowerCase()));
	for (const label of normalizeStringList(input.addLabels) ?? []) {
		if (!seen.has(label.toLowerCase())) labels.push(label);
		seen.add(label.toLowerCase());
	}
	const removed = new Set(normalizeStringList(input.removeLabels)?.map((label) => label.toLowerCase()));
	const next = labels.filter((label) => !removed.has(label.toLowerCase()));
	return {
		...input,
		addLabels: undefined,
		removeLabels: undefined,
		labels: input.labels === undefined && stringArraysEqual(next, visible.labels) ? undefined : next,
	};
}

/**
 * The edit rule shared by the list fields: `replace` sets the whole list, then `add` appends the
 * entries that are not listed yet (listed entries keep their place), then `remove` drops exact matches.
 * The replace, add and remove values are trimmed, and blank or repeated values among them are dropped;
 * the current entries are kept as stored.
 */
function editStringList(current: string[], edit: { replace?: string[]; add?: string[]; remove?: string[] }): string[] {
	const next = edit.replace === undefined ? [...current] : (normalizeStringList(edit.replace) ?? []);
	for (const entry of normalizeStringList(edit.add) ?? []) {
		if (!next.includes(entry)) next.push(entry);
	}
	const removals = new Set(normalizeStringList(edit.remove));
	return next.filter((entry) => !removals.has(entry));
}

/**
 * Dependencies are validated against this project's working copy on both the create and the edit
 * path. Each project keeps its own task IDs, so a task in another workspace project is never found.
 */
export function formatMissingDependenciesError(invalid: string[]): Error {
	return new Error(
		`Dependencies not found in this project: ${invalid.join(", ")}. A task can only depend on tasks in its own project. ${LOCAL_TASK_LOOKUP_HINT}`,
	);
}
/**
 * Structured-section input that contains its own sentinel marker as a whole
 * line is rejected before any write: wrapping it would nest markers and hide
 * the stored content from every reader (GitHub issue #932).
 */
export function assertSectionInputsSafe(input: {
	description?: string;
	implementationPlan?: string;
	implementationNotes?: string;
	finalSummary?: string;
	appendImplementationPlan?: string[];
	appendImplementationNotes?: string[];
	appendFinalSummary?: string[];
}): void {
	assertSectionInputHasNoMarkerLines(input.description, "description");
	assertSectionInputHasNoMarkerLines(input.implementationPlan, "implementationPlan");
	assertSectionInputHasNoMarkerLines(input.implementationNotes, "implementationNotes");
	assertSectionInputHasNoMarkerLines(input.finalSummary, "finalSummary");
	for (const value of input.appendImplementationPlan ?? []) {
		assertSectionInputHasNoMarkerLines(value, "implementationPlan");
	}
	for (const value of input.appendImplementationNotes ?? []) {
		assertSectionInputHasNoMarkerLines(value, "implementationNotes");
	}
	for (const value of input.appendFinalSummary ?? []) {
		assertSectionInputHasNoMarkerLines(value, "finalSummary");
	}
}

/**
 * The milestone ID to store when a task or draft is created or edited, or undefined for a blank value, which
 * clears it. The CLI, the terminal UI and the browser all get this check from core, so none of them needs its own.
 * A board move does not use it. It takes the milestone of the target lane, see {@link resolveMilestoneAfterDrop}.
 */
export async function normalizeMilestone(core: Core, value: string | null | undefined): Promise<string | undefined> {
	if (!value?.trim()) return undefined;
	try {
		return requireMilestoneId(value, await core.fs.listMilestones(), await core.fs.listArchivedMilestones());
	} catch (error) {
		if (error instanceof UnknownMilestoneError) await refuseWorkspaceMilestone(core, value);
		throw error;
	}
}

/**
 * Refuses a milestone that only the workspace has, naming the command that adds it to this project. Does nothing
 * when the project was opened on its own, because a project does not know its workspace.
 */
async function refuseWorkspaceMilestone(core: Core, value: string): Promise<void> {
	const workspace = await core.recordWorkspace();
	if (!workspace || workspace.current.id === ".") return;
	const milestones = (await workspace.byLinkName(".")?.open().fs.listMilestones()) ?? [];
	const shared = milestones.find((milestone) => milestoneKey(milestone.title) === milestoneKey(value));
	if (!shared) return;
	throw new UnknownMilestoneError(
		`Milestone "${shared.title}" was not found in this project, but its workspace has it. Run 'devkit milestone link "${shared.title}" ${workspace.current.id}' in the workspace to add this project to it.`,
	);
}

async function configuredChoice(core: Core, value: string, kind: "priority" | "type"): Promise<string> {
	const config = await core.fs.loadConfig();
	const resolved = kind === "priority" ? resolvePriorityValue(value, config) : resolveTaskTypeValue(value, config);
	if (resolved) return resolved;
	const valid =
		kind === "priority"
			? `values are: ${formatValidPriorityValues(config)}`
			: `types are: ${formatValidTaskTypeValues(config)}`;
	throw new Error(`Invalid ${kind}: ${value}. Valid ${valid}`);
}
export async function normalizePriority(core: Core, value: string | undefined) {
	return value === undefined || value.trim() === "" ? undefined : configuredChoice(core, value, "priority");
}
export async function normalizeTaskType(core: Core, value: string | undefined) {
	return value === undefined || value === "" ? undefined : configuredChoice(core, value, "type");
}

/**
 * Applies the fields of an edit to `task`. It does not check `expectedRevision`: the caller must do that first, under
 * the lock, with `loadTaskForEdit` for a task or `assertRevision` for a draft.
 */
export async function applyTaskUpdateInput(
	core: Core,
	task: Task,
	requested: TaskUpdateInput,
	statusResolver: (status: string) => Promise<string>,
	{
		snapshot,
		visible = task,
		checkbox,
	}: { snapshot?: TaskCorpusSnapshot; visible?: Task; checkbox?: TaskMarkdownCheckboxUpdate } = {},
): Promise<{ input: TaskUpdateInput; mutated: boolean }> {
	let input = withLabelEdits(requested, visible);
	if (checkbox) {
		const { field, index, checked } = checkbox;
		const next = toggleMarkdownCheckbox(visible[field] ?? "", index, checked);
		if (!next.changed) return { input: requested, mutated: false };
		input = { ...input, [field]: next.source };
	}
	assertSectionInputsSafe(input);
	if (
		input.acceptanceCriteria !== undefined ||
		input.removeAcceptanceCriteria?.length ||
		input.checkAcceptanceCriteria?.length ||
		input.uncheckAcceptanceCriteria?.length
	) {
		assertValidChecklistMarks(task.rawContent ?? "", "AC");
	}
	if (
		input.removeDefinitionOfDone?.length ||
		input.checkDefinitionOfDone?.length ||
		input.uncheckDefinitionOfDone?.length
	) {
		assertValidChecklistMarks(task.rawContent ?? "", "DOD");
	}
	let mutated = false;

	const applyStringField = (value: string | undefined, current: string | undefined, assign: (next: string) => void) => {
		if (typeof value === "string") {
			const next = value;
			if ((current ?? "") !== next) {
				assign(next);
				mutated = true;
			}
		}
	};

	if (input.title !== undefined) {
		const trimmed = input.title.trim();
		if (trimmed.length === 0) {
			throw new Error("Title cannot be empty.");
		}
		if (task.title !== trimmed) {
			task.title = trimmed;
			mutated = true;
		}
	}

	applyStringField(input.description, task.description, (next) => {
		task.description = next;
	});

	if (input.dueDate !== undefined) {
		const dueDate = input.dueDate === null ? undefined : normalizeDueDate(input.dueDate, "Due date");
		if (task.dueDate !== dueDate) {
			if (dueDate) task.dueDate = dueDate;
			else delete task.dueDate;
			mutated = true;
		}
	}

	if (input.status !== undefined) {
		const canonicalStatus = await statusResolver(input.status);
		if ((task.status ?? "") !== canonicalStatus) {
			task.status = canonicalStatus;
			mutated = true;
		}
	}

	if (input.priority !== undefined) {
		const normalizedPriority = await normalizePriority(core, String(input.priority));
		if (task.priority !== normalizedPriority) {
			task.priority = normalizedPriority;
			mutated = true;
		}
	}

	if (input.type !== undefined) {
		const normalizedType = await normalizeTaskType(core, String(input.type));
		if (task.type !== normalizedType) {
			task.type = normalizedType;
			mutated = true;
		}
	}

	const priorMilestone = task.milestone;
	if (input.milestone !== undefined) {
		const milestone = await normalizeMilestone(core, input.milestone);
		if (task.milestone !== milestone) {
			if (milestone) task.milestone = milestone;
			else delete task.milestone;
			mutated = true;
		}
	}

	if (input.specification !== undefined || (task.specification && priorMilestone !== task.milestone)) {
		const before = task.specification;
		await assignSpecification(core.fs, task, input.specification, input.milestone !== undefined);
		if (before !== task.specification || priorMilestone !== task.milestone) mutated = true;
	}
	if (input.ordinal !== undefined) {
		if (typeof input.ordinal !== "number" || !Number.isFinite(input.ordinal) || input.ordinal < 0) {
			throw new Error("Ordinal must be a non-negative number.");
		}
		if (task.ordinal !== input.ordinal) {
			task.ordinal = input.ordinal;
			mutated = true;
		}
	}

	if (input.assignee !== undefined) {
		const sanitizedAssignee = normalizeStringList(input.assignee) ?? [];
		if (!stringArraysEqual(sanitizedAssignee, task.assignee ?? [])) {
			task.assignee = sanitizedAssignee;
			mutated = true;
		}
	}

	if (input.labels !== undefined) {
		const next = normalizeStringList(input.labels) ?? [];
		if (!stringArraysEqual(task.labels ?? [], next)) {
			task.labels = next;
			mutated = true;
		}
	}

	const resolveDependencies = async (): Promise<void> => {
		let currentDependencies = [...(task.dependencies ?? [])];

		if (input.dependencies !== undefined) {
			const normalized = parseDelimitedStringList(input.dependencies) ?? [];
			const { valid, invalid } = await validateDependencies(normalized, core, task, snapshot);
			if (invalid.length > 0) {
				throw formatMissingDependenciesError(invalid);
			}
			if (!stringArraysEqual(valid, currentDependencies)) {
				currentDependencies = valid;
				mutated = true;
			}
		}

		if (input.addDependencies && input.addDependencies.length > 0) {
			const additions = parseDelimitedStringList(input.addDependencies) ?? [];
			const { valid, invalid } = await validateDependencies(additions, core, task, snapshot);
			if (invalid.length > 0) {
				throw formatMissingDependenciesError(invalid);
			}
			// Stored dependencies may use another spelling of the same ID (task-2 and TASK-2).
			for (const dep of valid) {
				if (!currentDependencies.some((existing) => taskIdsEqual(existing, dep))) {
					currentDependencies.push(dep);
					mutated = true;
				}
			}
		}

		if (input.removeDependencies && input.removeDependencies.length > 0) {
			const removals = parseDelimitedStringList(input.removeDependencies) ?? [];
			const filtered = currentDependencies.filter((dep) => !removals.some((removal) => taskIdsEqual(removal, dep)));
			if (!stringArraysEqual(filtered, currentDependencies)) {
				currentDependencies = filtered;
				mutated = true;
			}
		}

		task.dependencies = currentDependencies;
	};

	await resolveDependencies();

	const applyListEdit = (
		field: "references" | "documentation" | "decisions" | "modifiedFiles",
		current: string[],
		edit: { replace?: string[]; add?: string[]; remove?: string[] },
	): void => {
		const next = editStringList(current, edit);
		if (!stringArraysEqual(next, current)) {
			task[field] = next;
			mutated = true;
		}
	};

	applyListEdit("references", task.references ?? [], {
		replace: input.references,
		add: input.addReferences,
		remove: input.removeReferences,
	});
	applyListEdit("documentation", task.documentation ?? [], {
		replace: input.documentation,
		add: input.addDocumentation,
		remove: input.removeDocumentation,
	});
	// Decision IDs are compared in their canonical spelling, so "#1" and "decision-1" are the same entry.
	applyListEdit("decisions", normalizeDecisionReferenceList(task.decisions), {
		replace: input.decisions === undefined ? undefined : normalizeDecisionReferenceList(input.decisions),
		add: normalizeDecisionReferenceList(input.addDecisions),
		remove: normalizeDecisionReferenceList(input.removeDecisions),
	});
	applyListEdit("modifiedFiles", task.modifiedFiles ?? [], {
		replace: input.modifiedFiles,
		add: input.addModifiedFiles,
		remove: input.removeModifiedFiles,
	});

	const sanitizeAppendInput = (values: string[] | undefined): string[] => {
		if (!values) return [];
		return values.map((value) => String(value).trim()).filter((value) => value.length > 0);
	};

	const appendBlock = (
		existing: string | undefined,
		additions: string[] | undefined,
	): { value?: string; changed: boolean } => {
		const sanitizedAdditions = (additions ?? [])
			.map((value) => String(value).trim())
			.filter((value) => value.length > 0);
		if (sanitizedAdditions.length === 0) {
			return { value: existing, changed: false };
		}
		const current = (existing ?? "").trim();
		const additionBlock = sanitizedAdditions.join("\n\n");
		if (current.length === 0) {
			return { value: additionBlock, changed: true };
		}
		return { value: `${current}\n\n${additionBlock}`, changed: true };
	};

	const sanitizeCommentInput = (value: TaskCommentInput | string): TaskCommentInput => {
		const comment = typeof value === "string" ? { body: value } : value;
		const body = String(comment.body ?? "")
			.replace(/\r\n/g, "\n")
			.trim();
		const author = comment.author?.replace(/\s+/g, " ").trim();
		const createdDate = comment.createdDate?.trim();
		const error = commentInputError({ body, author, createdDate });
		if (error) throw new Error(error);
		return { body, author, createdDate: createdDate || undefined };
	};

	if (input.clearImplementationPlan) {
		if (task.implementationPlan !== undefined) {
			task.implementationPlan = "";
			mutated = true;
		}
	}

	applyStringField(input.implementationPlan, task.implementationPlan, (next) => {
		task.implementationPlan = next;
	});

	const planAppends = sanitizeAppendInput(input.appendImplementationPlan);
	if (planAppends.length > 0) {
		const { value, changed } = appendBlock(task.implementationPlan, planAppends);
		if (changed) {
			task.implementationPlan = value;
			mutated = true;
		}
	}

	if (input.clearImplementationNotes) {
		if (task.implementationNotes !== undefined) {
			task.implementationNotes = "";
			mutated = true;
		}
	}

	applyStringField(input.implementationNotes, task.implementationNotes, (next) => {
		task.implementationNotes = next;
	});

	const notesAppends = sanitizeAppendInput(input.appendImplementationNotes);
	if (notesAppends.length > 0) {
		const { value, changed } = appendBlock(task.implementationNotes, notesAppends);
		if (changed) {
			task.implementationNotes = value;
			mutated = true;
		}
	}

	if (input.askQuestion !== undefined || input.answerQuestion !== undefined) {
		if (input.askQuestion !== undefined && input.answerQuestion !== undefined) {
			throw new Error("Ask or answer one question at a time.");
		}
		const entry = input.askQuestion ?? input.answerQuestion;
		const body = typeof entry?.body === "string" ? entry.body.replace(/\r\n?/g, "\n").trim() : "";
		if (!body) throw new Error("A task question or answer cannot be empty.");
		if (entry?.author !== undefined && typeof entry.author !== "string") throw new Error("The author must be text.");
		const author = entry?.author?.replace(/\s+/g, " ").trim();
		const message = { body, createdDate: formatUtcTimestamp(), ...(author && { author }) };
		const questions = task.questions ?? [];
		if (input.answerQuestion) {
			const { index } = input.answerQuestion;
			const question = questions.find((q) => q.index === index);
			if (!question) throw new Error(`Question Q${index} not found on ${task.id}.`);
			task.questions = questions.map((q) => (q === question ? { ...q, answers: [...q.answers, message] } : q));
		} else {
			const index = questions.reduce((highest, q) => Math.max(highest, q.index), 0) + 1;
			if (!Number.isSafeInteger(index)) throw new Error("No question number is available on this task.");
			task.questions = [...questions, { index, ...message, answers: [] }];
		}
		mutated = true;
	}

	if (input.appendComments && input.appendComments.length > 0) {
		const currentComments = Array.isArray(task.comments) ? task.comments.map((comment) => ({ ...comment })) : [];
		let nextIndex = currentComments.length > 0 ? Math.max(...currentComments.map((comment) => comment.index)) + 1 : 1;
		const createdDate = formatUtcTimestamp();
		for (const value of input.appendComments) {
			const sanitized = sanitizeCommentInput(value);
			currentComments.push({
				index: nextIndex++,
				body: sanitized.body,
				createdDate: sanitized.createdDate ?? createdDate,
				...(sanitized.author && { author: sanitized.author }),
			});
			mutated = true;
		}
		if (mutated) {
			task.comments = currentComments;
		}
	}

	if (input.clearFinalSummary) {
		if (task.finalSummary !== undefined) {
			task.finalSummary = "";
			mutated = true;
		}
	}

	applyStringField(input.finalSummary, task.finalSummary, (next) => {
		task.finalSummary = next;
	});

	const finalSummaryAppends = sanitizeAppendInput(input.appendFinalSummary);
	if (finalSummaryAppends.length > 0) {
		const { value, changed } = appendBlock(task.finalSummary, finalSummaryAppends);
		if (changed) {
			task.finalSummary = value;
			mutated = true;
		}
	}

	let acceptanceCriteria = Array.isArray(task.acceptanceCriteriaItems)
		? task.acceptanceCriteriaItems.map((criterion) => ({ ...criterion }))
		: [];

	const rebuildIndices = () => {
		acceptanceCriteria = acceptanceCriteria.map((criterion, index) => ({
			...criterion,
			index: index + 1,
		}));
	};

	if (input.acceptanceCriteria !== undefined) {
		const unmatchedCriteria = [...acceptanceCriteria];
		const sanitized = input.acceptanceCriteria
			.map((criterion) => ({
				text: normalizeAcceptanceCriterionText(String(criterion.text ?? "")),
				checked: criterion.checked,
			}))
			.filter((criterion) => criterion.text.length > 0)
			.map((criterion, index) => {
				const matchIndex = unmatchedCriteria.findIndex((previous) => previous.text.trim() === criterion.text);
				const previous = matchIndex < 0 ? undefined : unmatchedCriteria.splice(matchIndex, 1)[0];
				return {
					index: index + 1,
					text: criterion.text,
					checked: typeof criterion.checked === "boolean" ? criterion.checked : (previous?.checked ?? false),
				};
			});
		acceptanceCriteria = sanitized;
		mutated = true;
	}

	if (input.addAcceptanceCriteria && input.addAcceptanceCriteria.length > 0) {
		const additions = input.addAcceptanceCriteria
			.map((criterion) =>
				normalizeAcceptanceCriterionText(typeof criterion === "string" ? criterion : String(criterion.text ?? "")),
			)
			.filter((text) => text.length > 0);
		let index =
			acceptanceCriteria.length > 0 ? Math.max(...acceptanceCriteria.map((criterion) => criterion.index)) + 1 : 1;
		for (const text of additions) {
			acceptanceCriteria.push({ index: index++, text, checked: false });
			mutated = true;
		}
	}

	if (input.removeAcceptanceCriteria && input.removeAcceptanceCriteria.length > 0) {
		const removalSet = new Set(input.removeAcceptanceCriteria);
		const beforeLength = acceptanceCriteria.length;
		acceptanceCriteria = acceptanceCriteria.filter((criterion) => !removalSet.has(criterion.index));
		if (acceptanceCriteria.length === beforeLength) {
			throw new Error(
				`Acceptance criterion ${Array.from(removalSet)
					.map((index) => `#${index}`)
					.join(", ")} not found. ${formatAvailableIndexHint(
					acceptanceCriteria,
					"No acceptance criteria are defined.",
				)}`,
			);
		}
		mutated = true;
		rebuildIndices();
	}

	const toggleItems = (
		items: typeof acceptanceCriteria,
		name: string,
		empty: string,
		indices: number[] | undefined,
		checked: boolean,
	) => {
		if (!indices || indices.length === 0) return;
		const missing: number[] = [];
		for (const index of indices) {
			const criterion = items.find((item) => item.index === index);
			if (!criterion) {
				missing.push(index);
				continue;
			}
			if (criterion.checked !== checked) {
				criterion.checked = checked;
				mutated = true;
			}
		}
		if (missing.length > 0) {
			const label = missing.map((index) => `#${index}`).join(", ");
			throw new Error(`${name} ${label} not found. ${formatAvailableIndexHint(items, empty)}`);
		}
	};

	toggleItems(
		acceptanceCriteria,
		"Acceptance criterion",
		"No acceptance criteria are defined.",
		input.checkAcceptanceCriteria,
		true,
	);
	toggleItems(
		acceptanceCriteria,
		"Acceptance criterion",
		"No acceptance criteria are defined.",
		input.uncheckAcceptanceCriteria,
		false,
	);

	task.acceptanceCriteriaItems = acceptanceCriteria;

	let definitionOfDone = Array.isArray(task.definitionOfDoneItems)
		? task.definitionOfDoneItems.map((criterion) => ({ ...criterion }))
		: [];

	const rebuildDefinitionIndices = () => {
		definitionOfDone = definitionOfDone.map((criterion, index) => ({
			...criterion,
			index: index + 1,
		}));
	};

	if (input.addDefinitionOfDone && input.addDefinitionOfDone.length > 0) {
		const additions = input.addDefinitionOfDone
			.map((criterion) =>
				normalizeChecklistText(
					typeof criterion === "string" ? criterion : String(criterion.text ?? ""),
					"Definition of Done items",
				),
			)
			.filter((text) => text.length > 0);
		let index = definitionOfDone.length > 0 ? Math.max(...definitionOfDone.map((criterion) => criterion.index)) + 1 : 1;
		for (const text of additions) {
			definitionOfDone.push({ index: index++, text, checked: false });
			mutated = true;
		}
	}

	toggleItems(
		definitionOfDone,
		"Definition of Done item",
		"No Definition of Done items are defined.",
		input.checkDefinitionOfDone,
		true,
	);
	toggleItems(
		definitionOfDone,
		"Definition of Done item",
		"No Definition of Done items are defined.",
		input.uncheckDefinitionOfDone,
		false,
	);

	if (input.removeDefinitionOfDone && input.removeDefinitionOfDone.length > 0) {
		const removalSet = new Set(input.removeDefinitionOfDone);
		const beforeLength = definitionOfDone.length;
		definitionOfDone = definitionOfDone.filter((criterion) => !removalSet.has(criterion.index));
		if (definitionOfDone.length === beforeLength) {
			throw new Error(
				`Definition of Done item ${Array.from(removalSet)
					.map((index) => `#${index}`)
					.join(", ")} not found. ${formatAvailableIndexHint(
					definitionOfDone,
					"No Definition of Done items are defined.",
				)}`,
			);
		}
		mutated = true;
		rebuildDefinitionIndices();
	}

	task.definitionOfDoneItems = definitionOfDone;

	return { input, mutated };
}
