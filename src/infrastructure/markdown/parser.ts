import { parseSourceQuestion } from "../../features/decisions/domain/decision-source-question.ts";
import type { Decision, PendingPromotion } from "../../features/decisions/types/decisions.ts";
import type { Document } from "../../features/documents/types/documents.ts";
import type { Milestone } from "../../features/milestones/types/milestones.ts";
import { optionalText, validPin } from "../../features/planning/domain/records.ts";
import { normalizePriorityValue } from "../../features/settings/domain/priority-config.ts";
import { normalizeDueDate } from "../../features/tasks/domain/due-date.ts";
import { requireTaskId } from "../../features/tasks/domain/task-id.ts";
import {
	type ChecklistItemNumbers,
	TASK_FIELDS,
	type Task,
	type TaskFieldTimes,
	type WorkflowHistoryEntry,
} from "../../features/tasks/types/tasks.ts";
import { getRevision } from "../../shared/revision.ts";
import type { ParsedMarkdown } from "../../shared/types/index.ts";
import { formatUtcTimestamp, parseStoredUtcDate, requireStoredDate } from "../../shared/utc-timestamp.ts";
import { DOCUMENT_EXCLUSION_FIELD, markdownHeader, readMarkdownFile } from "./document-file.ts";
import { normalizeYamlOpeningLine, parseFrontmatter, preprocessFrontmatter } from "./frontmatter.ts";
import { getDecisionSections } from "./structured-sections.ts";
import { taskWithDetails } from "./task-body.ts";
import { readTaskQuestions } from "./task-questions.ts";

function normalizeDate(value: unknown): string {
	if (!value) return "";
	if (value instanceof Date) {
		return value.toISOString();
	}
	const str = String(value)
		.trim()
		.replace(/^['"]|['"]$/g, "");
	if (!str) return "";

	// Check for date-only format (YYYY-MM-DD)
	const match = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	if (match) {
		return `${match[1]}-${match[2]}-${match[3]}`;
	}
	return str;
}

export function parseMarkdown(content: string, dateFields: readonly string[] = []): ParsedMarkdown {
	const source = normalizeYamlOpeningLine(content).replace(
		/^---\r?\n([\s\S]*?)\r?\n---/,
		(_header, fields: string) => `---\n${preprocessFrontmatter(fields)}\n---`,
	);
	const parsed = parseFrontmatter(source, dateFields);
	return {
		frontmatter: parsed.data,
		content: parsed.content.trim(),
	};
}

export class TaskDependenciesParseError extends Error {
	constructor(taskId: string, entryIndex?: number) {
		const location = entryIndex === undefined ? "the field" : `entry ${entryIndex + 1}`;
		super(
			`Invalid dependencies in task ${taskId || "(missing id)"}: ${location} contains a mapping or nested list. Use a list of task IDs in the task Markdown.`,
		);
		this.name = "TaskDependenciesParseError";
	}
}

function isStructuredDependency(value: unknown): boolean {
	return Array.isArray(value) || Object.prototype.toString.call(value) === "[object Object]";
}

export class TaskHistoryParseError extends Error {
	constructor(path: string, expected: string) {
		super(`Invalid ${path}: expected ${expected}.`);
		this.name = "TaskHistoryParseError";
	}
}

function historyInstant(value: unknown, path: string): Date {
	const time = typeof value === "string" && value.endsWith("Z") && parseStoredUtcDate(value);
	if (!time) throw new TaskHistoryParseError(path, "a UTC timestamp ending in Z");
	return time;
}

export function readFieldTimes(value: unknown): TaskFieldTimes | undefined {
	if (value === undefined) return;
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new TaskHistoryParseError("field_updated_at", "a mapping of fields to UTC timestamps");
	const times: TaskFieldTimes = {};
	for (const [key, time] of Object.entries(value)) {
		const field = TASK_FIELDS.find((name) => name === key);
		const path = `field_updated_at.${key}`;
		if (!field) throw new TaskHistoryParseError(path, `one of ${TASK_FIELDS.join(", ")}`);
		times[field] = historyInstant(time, path).toISOString();
	}
	return Object.keys(times).length ? times : undefined;
}

function readItemNumbers(value: unknown): ChecklistItemNumbers | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value)) return;
	const numbers: ChecklistItemNumbers = {};
	for (const list of ["ac", "dod"] as const) {
		const items = (value as Record<string, unknown>)[list];
		const readable = Array.isArray(items)
			? items.filter((item): item is number => typeof item === "number" && Number.isInteger(item) && item > 0)
			: [];
		if (readable.length) numbers[list] = readable;
	}
	return numbers.ac || numbers.dod ? numbers : undefined;
}

/** Rebuild entries in a stable key order for cross-branch comparisons. */
export function readWorkflowHistory(value: unknown): WorkflowHistoryEntry[] | undefined {
	if (value === undefined) return;
	if (!Array.isArray(value)) throw new TaskHistoryParseError("workflow_history", "a list of changes");
	const entries: WorkflowHistoryEntry[] = [];
	for (const [index, item] of value.entries()) {
		const path = `workflow_history[${index}]`;
		if (!item || typeof item !== "object" || Array.isArray(item))
			throw new TaskHistoryParseError(path, "a change with a UTC timestamp");
		const fields = item as Record<string, unknown>;
		const at = historyInstant(fields.at, `${path}.at`);
		const entry: WorkflowHistoryEntry = { at: at.getUTCMilliseconds() ? at.toISOString() : formatUtcTimestamp(at) };
		if (typeof fields.author === "string" && fields.author.trim()) entry.author = fields.author.trim();
		if (typeof fields.from === "string") entry.from = fields.from;
		if (typeof fields.status === "string") entry.status = fields.status;
		const checked = readItemNumbers(fields.checked);
		if (checked) entry.checked = checked;
		const unchecked = readItemNumbers(fields.unchecked);
		if (unchecked) entry.unchecked = unchecked;
		if (entry.status === undefined && !checked && !unchecked)
			throw new TaskHistoryParseError(path, "a status or checklist change");
		entries.push(entry);
	}
	return entries.length ? entries : undefined;
}

export function parseTask(content: string): Task {
	return taskWithDetails(parseTaskSummary(content));
}

/** Parse the fields needed to identify, filter and link tasks. Questions also validate the file.
 * Checklists and prose stay in rawContent until a displayed row or a detail read needs them. */
export function parseTaskSummary(content: string): Task {
	const { frontmatter, content: rawContent } = parseMarkdown(content, [
		"created_date",
		"updated_date",
		"field_updated_at",
		"workflow_history",
	]);
	const id = requireTaskId(String(frontmatter.id || ""));
	const dependencies = frontmatter.dependencies;
	if (Array.isArray(dependencies)) {
		const invalidIndex = dependencies.findIndex(isStructuredDependency);
		if (invalidIndex !== -1) throw new TaskDependenciesParseError(id, invalidIndex);
	} else if (isStructuredDependency(dependencies)) {
		throw new TaskDependenciesParseError(id);
	}

	const priority = normalizePriorityValue(frontmatter.priority ? String(frontmatter.priority) : undefined);
	const questions = rawContent ? readTaskQuestions(rawContent) : [];

	return {
		fileRevision: getRevision(content),
		fieldUpdatedAt: readFieldTimes(frontmatter.field_updated_at),
		id,
		title: String(frontmatter.title || ""),
		status: String(frontmatter.status || ""),
		assignee: Array.isArray(frontmatter.assignee)
			? frontmatter.assignee.map(String)
			: frontmatter.assignee
				? [String(frontmatter.assignee)]
				: [],
		reporter: frontmatter.reporter ? String(frontmatter.reporter) : undefined,
		createdDate: requireStoredDate(normalizeDate(frontmatter.created_date)),
		updatedDate: frontmatter.updated_date ? requireStoredDate(normalizeDate(frontmatter.updated_date)) : undefined,
		dueDate: normalizeDueDate(frontmatter.due_date, "due_date"),
		labels: Array.isArray(frontmatter.labels) ? frontmatter.labels.map(String) : [],
		...(frontmatter.devkit_specification !== undefined && {
			specification: validPin(frontmatter.devkit_specification, "specification"),
		}),
		milestone: frontmatter.milestone ? String(frontmatter.milestone) : undefined,
		dependencies: Array.isArray(dependencies) ? dependencies.map(String) : [],
		references: Array.isArray(frontmatter.references) ? frontmatter.references.map(String) : [],
		documentation: Array.isArray(frontmatter.documentation) ? frontmatter.documentation.map(String) : [],
		decisions: Array.isArray(frontmatter.decisions) ? frontmatter.decisions.map(String) : [],
		modifiedFiles: Array.isArray(frontmatter.modified_files) ? frontmatter.modified_files.map(String) : [],
		rawContent,
		bodyDeferred: true,
		...(questions.length && { questions }),
		parentTaskId: frontmatter.parent_task_id ? String(frontmatter.parent_task_id) : undefined,
		subtasks: Array.isArray(frontmatter.subtasks) ? frontmatter.subtasks.map(String) : undefined,
		priority,
		type: frontmatter.type ? String(frontmatter.type) : undefined,
		ordinal: frontmatter.ordinal !== undefined ? Number(frontmatter.ordinal) : undefined,
		onStatusChange: frontmatter.onStatusChange ? String(frontmatter.onStatusChange) : undefined,
		workflowHistory: readWorkflowHistory(frontmatter.workflow_history),
	};
}

function readPendingPromotion(receipt: unknown): PendingPromotion | undefined {
	if (!receipt || typeof receipt !== "object") return;
	if (!("sourceHash" in receipt) || typeof receipt.sourceHash !== "string") return;
	if (!("sourceFile" in receipt) || typeof receipt.sourceFile !== "string") return;
	const result: PendingPromotion = { sourceHash: receipt.sourceHash, sourceFile: receipt.sourceFile };
	if ("linkHashes" in receipt && receipt.linkHashes && typeof receipt.linkHashes === "object") {
		result.linkHashes = Object.fromEntries(
			Object.entries(receipt.linkHashes).filter(([, hash]) => typeof hash === "string"),
		);
	}
	return result;
}

export function parseDecision(content: string): Decision {
	const { frontmatter, content: rawContent } = parseMarkdown(content, ["date", "updated_date"]);
	const sections = getDecisionSections(rawContent);
	const pendingPromotion = readPendingPromotion(frontmatter.promotion_pending);

	return {
		revision: getRevision(content),
		id: String(frontmatter.id || ""),
		title: String(frontmatter.title || ""),
		date: requireStoredDate(normalizeDate(frontmatter.date)),
		updatedDate: frontmatter.updated_date ? requireStoredDate(normalizeDate(frontmatter.updated_date)) : undefined,
		sourceQuestion: parseSourceQuestion(frontmatter.source_question),
		...(typeof frontmatter.answer_promotion === "string" && { promotionId: frontmatter.answer_promotion }),
		...(typeof frontmatter.source_project === "string" && { sourceProject: frontmatter.source_project }),
		...(typeof frontmatter.source_decision === "string" && { sourceDecisionId: frontmatter.source_decision }),
		...(pendingPromotion && { pendingPromotion }),
		supersededBy: frontmatter.superseded_by ? String(frontmatter.superseded_by) : undefined,
		status: String(frontmatter.status || "proposed"),
		context: sections.context ?? "",
		decision: sections.decision ?? "",
		consequences: sections.consequences ?? "",
		alternatives: sections.alternatives,
		rawContent, // Raw markdown content without frontmatter
	};
}

export function parseDocument(content: string, path?: string): Document {
	const revision = getRevision(content);
	const header = path === undefined ? "" : markdownHeader(content);
	if (path !== undefined && !header) {
		return { revision, ...readMarkdownFile(content.replace(/^\uFEFF/, ""), path, "") };
	}
	const { frontmatter, content: rawContent } = parseMarkdown(content, ["created_date", "updated_date"]);
	const exclusion = frontmatter[DOCUMENT_EXCLUSION_FIELD] === true ? { excludedFromDevKit: true } : {};
	if (path !== undefined && !Object.hasOwn(frontmatter, "id")) {
		return {
			revision,
			...readMarkdownFile(content.slice(header.length), path, String(frontmatter.title || "")),
			...exclusion,
		};
	}
	const pendingPromotion = readPendingPromotion(frontmatter.promotion_pending);
	return {
		revision,
		...exclusion,
		...(path !== undefined && { path }),
		id: String(frontmatter.id || ""),
		title: String(frontmatter.title || (path ? readMarkdownFile(rawContent, path, "").title : "")),
		createdDate: requireStoredDate(normalizeDate(frontmatter.created_date)),
		updatedDate: frontmatter.updated_date ? requireStoredDate(normalizeDate(frontmatter.updated_date)) : undefined,
		...(typeof frontmatter.source_project === "string" && { sourceProject: frontmatter.source_project }),
		...(typeof frontmatter.source_document === "string" && { sourceDocumentId: frontmatter.source_document }),
		...(pendingPromotion && { pendingPromotion }),
		rawContent,
		labels: Array.isArray(frontmatter.labels) ? frontmatter.labels.map(String) : undefined,
	};
}

export function parseMilestone(content: string): Milestone {
	const { frontmatter, content: rawContent } = parseMarkdown(content);
	const projectMilestones = frontmatter.project_milestones;
	const roadmap = validPin(frontmatter.devkit_roadmap, "roadmap");
	const outcome = optionalText(frontmatter.devkit_outcome, "outcome");
	const releaseGoal = optionalText(frontmatter.devkit_release_goal, "release goal");
	const creationKey = frontmatter.creation_key;

	return {
		revision: getRevision(content),
		id: String(frontmatter.id || ""),
		title: String(frontmatter.title || ""),
		dueDate: normalizeDueDate(frontmatter.due_date, "due_date"),
		...(typeof creationKey === "string" && { creationKey }),
		...(roadmap && { roadmap }),
		...(outcome && { outcome }),
		...(releaseGoal && { releaseGoal }),
		...(Array.isArray(projectMilestones) && { projectMilestones: projectMilestones.map(String) }),
		description: extractSection(rawContent, "Description") || "",
		rawContent,
	};
}

export function extractSection(content: string, sectionTitle: string): string | undefined {
	// Normalize to LF for reliable matching across platforms
	const src = content.replace(/\r\n/g, "\n");
	const regex = new RegExp(`(?:^|\\n)## ${sectionTitle}[\\t ]*(?=\\n|$)([\\s\\S]*?)(?=\\n## |$)`, "i");
	const match = src.match(regex);
	return match?.[1]?.trim();
}
