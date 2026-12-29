/**
 * The plain-text row of each record that `task list`, `draft list`, `milestone list`, `search`, `doc list`,
 * `doc search`, `decision list` and `decision search` print. In a project a command prints the row
 * as it is or indented under a heading. At a workspace root the same command prints the same row
 * after the project tag (and, in `search`, the record type), so a row shows the same facts at both
 * levels.
 */

import type { Decision } from "../../features/decisions/types/decisions.ts";
import { documentSelector } from "../../features/documents/domain/document-id.ts";
import type { Document } from "../../features/documents/types/documents.ts";
import type { ArchivedMilestoneRow, MilestoneRow } from "../../features/milestones/services/milestone-progress.ts";
import type { DecisionSearchResult, DocumentSearchResult, SearchResult } from "../../features/search/types/search.ts";
import { formatAcceptanceCriteriaSummarySuffix } from "../../features/tasks/tui/acceptance-criteria-progress.ts";
import type { Task } from "../../features/tasks/types/tasks.ts";
import { formatUtcDateForDisplay } from "../../shared/utc-date-display.ts";

/** A task row. `includeStatus` adds the status, for lists that do not group tasks under status headings. */
export function formatTaskListRow(task: Task, options: { includeStatus?: boolean } = {}): string {
	const priorityIndicator = task.priority ? `[${task.priority.toUpperCase()}] ` : "";
	const typeIndicator = task.type ? `[${task.type}] ` : "";
	const statusIndicator = options.includeStatus && task.status ? ` (${task.status})` : "";
	const acceptanceCriteria = formatAcceptanceCriteriaSummarySuffix(task);
	const dueDate = task.dueDate ? ` (due ${formatUtcDateForDisplay(task.dueDate)})` : "";
	return `${priorityIndicator}${typeIndicator}${task.id} - ${task.title}${statusIndicator}${acceptanceCriteria}${dueDate}`;
}

export function formatDraftListRow(draft: Task): string {
	const priorityIndicator = draft.priority ? `[${draft.priority.toUpperCase()}] ` : "";
	return `${priorityIndicator}${draft.id} - ${draft.title}`;
}

/** A row of `milestone list`, or of a linked milestone, which can be archived. */
export function formatMilestoneListRow(milestone: MilestoneRow): string {
	const { id, title, doneCount, total, dueDate, archived } = milestone;
	const due = dueDate ? `, due ${formatUtcDateForDisplay(dueDate)}` : "";
	return `${id}: ${title} (${doneCount}/${total} done${due}${archived ? ", archived" : ""})`;
}

/** A row of `milestone list --archived`, which shows no progress. */
export function formatArchivedMilestoneListRow({ id, title, dueDate }: ArchivedMilestoneRow): string {
	return `${id}: ${title}${dueDate ? `, due ${formatUtcDateForDisplay(dueDate)}` : ""}`;
}

/** A document row, named by the selector `doc view` takes. */
export function formatDocumentListRow(document: Document): string {
	return `${documentSelector(document)} - ${document.title}`;
}

export function formatDecisionListRow(decision: Decision): string {
	const status = decision.status ? ` (${decision.status})` : "";
	const replacement = decision.supersededBy ? ` [superseded by ${decision.supersededBy}]` : "";
	return `${decision.id} - ${decision.title}${status}${replacement}`;
}

/** The relevance suffix of a search row, where higher is better; empty without a score. */
function formatSearchScore(score: number | null): string {
	if (score === null || score === undefined) {
		return "";
	}
	// Invert score so higher is better (Fuse.js uses 0=perfect match, 1=no match)
	const invertedScore = 1 - score;
	return ` [score ${invertedScore.toFixed(3)}]`;
}

/** A `search` row. Its decision row leaves out the status that `decision list` and `decision search` show. */
export function formatSearchResultRow(result: SearchResult): string {
	const scoreText = formatSearchScore(result.score);
	if (result.type === "task") {
		const { task } = result;
		const statusText = task.status ? ` (${task.status})` : "";
		const priorityText = task.priority ? ` [${task.priority.toUpperCase()}]` : "";
		return `${task.id} - ${task.title}${statusText}${priorityText}${scoreText}`;
	}
	if (result.type === "document") return `${formatDocumentListRow(result.document)}${scoreText}`;
	return `${result.decision.id} - ${result.decision.title}${scoreText}`;
}

/** A `doc search` row. A document managed by DevKit also shows its path and labels. */
export function formatDocumentSearchRow(result: DocumentSearchResult): string {
	const { document } = result;
	const labels = document.labels?.length ? document.labels.join(", ") : "(none)";
	const metadata = document.kind === "file" ? "" : ` (path: ${document.path ?? "(unknown)"}, labels: ${labels})`;
	return `${formatDocumentListRow(document)}${metadata}${formatSearchScore(result.score)}`;
}

export function formatDecisionSearchRow(result: DecisionSearchResult): string {
	return `${formatDecisionListRow(result.decision)}${formatSearchScore(result.score)}`;
}
