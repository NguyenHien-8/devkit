import type { LabelMatchMode, RecordSource } from "../../../shared/types/index.ts";
export interface SourceDependency {
	id: string;
	status: TaskStatus;
	archived: boolean;
}

export type TaskStatus = string;
/** Which list owns a task. A task in its final workflow status can still be active on the board. */
export type TaskRecordState = "active" | "completed" | "archived";

// Structured Acceptance Criterion (domain-level)
export interface AcceptanceCriterion {
	index: number; // 1-based
	text: string;
	checked: boolean;
}

export interface AcceptanceCriterionInput {
	text: string;
	checked?: boolean;
}

export interface TaskComment {
	index: number;
	body: string;
	createdDate: string;
	author?: string;
}

export interface TaskQuestionMessage {
	body: string;
	createdDate: string;
	author?: string;
}

export interface TaskQuestion extends TaskQuestionMessage {
	index: number;
	answers: TaskQuestionMessage[];
	/** One-based answer number for a published or pending decision. */
	decisionAnswer?: number;
	/** Identifies this promotion even if the task and decision IDs are later reused. */
	promotionId?: string;
	/** ID of the project decision created from this answer. */
	decisionId?: string;
	/** Present only while publishing the decision and its return link. */
	pendingDecisionId?: string;
}

export interface TaskCommentInput {
	body: string;
	author?: string;
	createdDate?: string;
}

export const TASK_FIELDS = ["status", "assignee", "labels", "content"] as const;
export type TaskField = (typeof TASK_FIELDS)[number];
export type TaskFieldTimes = Partial<Record<TaskField, string>>;

/** Checklist items by their 1-based number in the list as the command saved it. A later removal renumbers the list. */
export interface ChecklistItemNumbers {
	/** Acceptance criteria. */
	ac?: number[];
	/** Definition of Done items. */
	dod?: number[];
}

/**
 * One DevKit command that put a task on the board or changed its status or checkboxes. The rules
 * that write entries live in `src/features/tasks/domain/workflow-history.ts`.
 */
export interface WorkflowHistoryEntry {
	/** Optional self-reported name, independent of the assignee. */
	author?: string;
	/** When the command saved the task, UTC to the second. */
	at: string;
	/**
	 * The status before a status change. Absent when the task entered the board (created, or promoted
	 * from a draft) and on entries that only change checkboxes.
	 */
	from?: string;
	/** The status after the change. Present only when the status changed or the task entered the board. */
	status?: string;
	checked?: ChecklistItemNumbers;
	unchecked?: ChecklistItemNumbers;
}

export interface Task {
	/** Display values on browser rows. Body sections are available on a single-record read. */
	rowSummary?: {
		commentCount: number;
		acceptance: { checked: number; total: number } | null;
		/** Whether finishing the task needs a confirmation. See `hasUncheckedItems` in `src/features/tasks/domain/task-completion.ts`. */
		hasUncheckedItems: boolean;
		openQuestion?: { question: Pick<TaskQuestion, "index" | "createdDate" | "body">; more: number };
		completionLine?: string;
	};
	/** Status in the source that declares the dependency. A null value means missing or ambiguous. */
	sourceDependencies?: Record<string, SourceDependency | null>;
	/** Only explicit changes are written to Markdown. Resolved views may also carry inferred times. */
	fieldUpdatedAt?: TaskFieldTimes;
	/** Present only on a view, never copied to a Markdown file. */
	fieldSources?: Partial<Record<TaskField, RecordSource>>;
	/** Local dependency facts when the displayed version differs. Null means no local file. */
	checkoutDependency?: Pick<Task, "id" | "title" | "status" | "dependencies"> | null;
	id: string;
	title: string;
	status: TaskStatus;
	assignee: string[];
	reporter?: string;
	createdDate: string;
	updatedDate?: string;
	dueDate?: string;
	labels: string[];
	milestone?: string;
	specification?: string;
	dependencies: string[];
	references?: string[];
	documentation?: string[];
	decisions?: string[];
	modifiedFiles?: string[];
	readonly rawContent?: string; // Raw markdown content without frontmatter (read-only: do not modify directly)
	/** Store rows keep the original Markdown. Use taskWithDetails before reading or editing its deferred sections. */
	readonly bodyDeferred?: true;
	description?: string;
	implementationPlan?: string;
	implementationNotes?: string;
	comments?: TaskComment[];
	questions?: TaskQuestion[];
	finalSummary?: string;
	/** Structured acceptance criteria parsed from body (checked state + text + index) */
	acceptanceCriteriaItems?: AcceptanceCriterion[];
	/** Structured Definition of Done checklist parsed from body (checked state + text + index) */
	definitionOfDoneItems?: AcceptanceCriterion[];
	parentTaskId?: string;
	parentTaskTitle?: string;
	subtasks?: string[];
	subtaskSummaries?: Array<{ id: string; title: string }>;
	priority?: string;
	/** Semantic task type (e.g. bug, feature). Allowed values come from config `types` (defaults to DEFAULT_TASK_TYPES); absent means untyped. */
	type?: string;
	branch?: string;
	ordinal?: number;
	filePath?: string;
	/**
	 * The hash of the one file that this task was read from or saved to. It protects that file between a read and a write.
	 * It says nothing about a task that is shown with values of several branches. The revision that people and agents pass
	 * to an edit is `TaskDetail.revision`.
	 */
	fileRevision?: string;
	// Metadata fields
	lastModified?: Date;
	source?: "local" | "remote" | "archived" | "local-branch";
	/** Optional per-task callback command to run on status change (overrides global config) */
	onStatusChange?: string;
	/**
	 * Stored as `workflow_history`, oldest first; absent when nothing was recorded. A task shown from
	 * several branches lists the entries of every copy, but a save keeps only its own file's entries.
	 */
	workflowHistory?: WorkflowHistoryEntry[];
}

/**
 * Check if a task record comes from the local working copy, on the board or in the archive, rather
 * than from a remote or another local branch. It says where the record lives, not whether it can
 * be changed; see {@link isReadOnlyTask} for that.
 */
export function isWorkingCopyTask(task: Task): boolean {
	return task.source === undefined || task.source === "local" || task.source === "archived";
}

/**
 * Check if a task can be shown but not changed here: it belongs to another branch, or it is
 * archived. Every surface asks this one question before it offers or attempts a change.
 */
export function isReadOnlyTask(task: Task): boolean {
	return !isWorkingCopyTask(task) || Boolean(task.branch) || task.source === "archived";
}

export interface TaskCreateInput {
	author?: string;
	force?: boolean;
	title: string;
	dueDate?: string;
	description?: string;
	status?: TaskStatus;
	priority?: string;
	type?: string;
	ordinal?: number;
	milestone?: string;
	specification?: string;
	labels?: string[];
	assignee?: string[];
	dependencies?: string[];
	references?: string[];
	documentation?: string[];
	decisions?: string[];
	modifiedFiles?: string[];
	parentTaskId?: string;
	implementationPlan?: string;
	implementationNotes?: string;
	finalSummary?: string;
	acceptanceCriteria?: AcceptanceCriterionInput[];
	definitionOfDoneAdd?: string[];
	disableDefinitionOfDoneDefaults?: boolean;
	rawContent?: string;
}

export interface TaskEditFields {
	title?: string;
	dueDate?: string | null;
	description?: string;
	status?: TaskStatus;
	priority?: string;
	type?: string;
	milestone?: string | null;
	specification?: string | null;
	labels?: string[];
	addLabels?: string[];
	removeLabels?: string[];
	assignee?: string[];
	ordinal?: number;
	dependencies?: string[];
	addDependencies?: string[];
	removeDependencies?: string[];
	references?: string[];
	addReferences?: string[];
	removeReferences?: string[];
	documentation?: string[];
	addDocumentation?: string[];
	removeDocumentation?: string[];
	decisions?: string[];
	addDecisions?: string[];
	removeDecisions?: string[];
	modifiedFiles?: string[];
	addModifiedFiles?: string[];
	removeModifiedFiles?: string[];
	implementationPlan?: string;
}

export interface TaskUpdateInput extends TaskEditFields {
	/** A move from the workspace overview needs consent before running a project command. */
	workspaceMove?: { confirmedHook?: string };
	author?: string;
	force?: boolean;
	takeOver?: string;
	/** `TaskDetail.revision` as the caller read it. The edit is refused when the shown task has another one by now. */
	expectedRevision?: string;
	appendImplementationPlan?: string[];
	clearImplementationPlan?: boolean;
	implementationNotes?: string;
	appendImplementationNotes?: string[];
	clearImplementationNotes?: boolean;
	appendComments?: Array<TaskCommentInput | string>;
	askQuestion?: { body: string; author?: string };
	answerQuestion?: { index: number; body: string; author?: string };
	finalSummary?: string;
	appendFinalSummary?: string[];
	clearFinalSummary?: boolean;
	acceptanceCriteria?: AcceptanceCriterionInput[];
	addAcceptanceCriteria?: Array<AcceptanceCriterionInput | string>;
	removeAcceptanceCriteria?: number[];
	checkAcceptanceCriteria?: number[];
	uncheckAcceptanceCriteria?: number[];
	addDefinitionOfDone?: Array<AcceptanceCriterionInput | string>;
	removeDefinitionOfDone?: number[];
	checkDefinitionOfDone?: number[];
	uncheckDefinitionOfDone?: number[];
	rawContent?: string;
}

export interface TaskListFilter {
	needsFeedback?: boolean;
	/** Matches any of these when several are given, mirroring `excludeStatus`. */
	status?: string | string[];
	excludeStatus?: string | string[];
	type?: string | string[];
	assignee?: string;
	unassigned?: boolean;
	priority?: string;
	milestone?: string;
	specification?: string;
	parentTaskId?: string;
	labels?: string[];
	/** Defaults to "any"; callers passing an explicitly typed label list use "all". */
	labelMatch?: LabelMatchMode;
}

export interface TaskDecisionNotice {
	decisionId: string;
	title?: string;
	status: "superseded" | "rejected" | "archived" | "missing";
	supersededBy?: string;
	activeSuccessorId?: string;
	activeSuccessorTitle?: string;
}
