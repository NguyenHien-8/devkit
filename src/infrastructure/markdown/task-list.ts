import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { RecordRefusedError } from "../../shared/entity-id.ts";
import { literalHtml, stripProseCommentsWithMap } from "./prose-comments.ts";

export const TASK_MARKDOWN_FIELDS = [
	"description",
	"implementationPlan",
	"implementationNotes",
	"finalSummary",
] as const;

export type TaskMarkdownCheckboxField = (typeof TASK_MARKDOWN_FIELDS)[number];

export interface MarkdownCheckboxUpdate {
	index: number;
	checked: boolean;
	expectedRevision: string;
}

export interface TaskMarkdownCheckboxUpdate extends MarkdownCheckboxUpdate {
	field: TaskMarkdownCheckboxField;
}

export function assertCheckboxUpdate(value: unknown): asserts value is MarkdownCheckboxUpdate {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new RecordRefusedError("Invalid checkbox update.");
	const input = value as Partial<MarkdownCheckboxUpdate>;
	if (typeof input.expectedRevision !== "string" || !input.expectedRevision.trim())
		throw new RecordRefusedError("A current revision is required.");
	if (
		typeof input.index !== "number" ||
		!Number.isSafeInteger(input.index) ||
		input.index < 0 ||
		typeof input.checked !== "boolean"
	) {
		throw new RecordRefusedError("Provide a non-negative checkbox index and a boolean checked state.");
	}
}

export interface MarkdownCheckboxItem {
	index: number;
	checked: boolean;
	markOffset: number;
}

export function isTaskMarkdownCheckboxField(value: unknown): value is TaskMarkdownCheckboxField {
	return typeof value === "string" && (TASK_MARKDOWN_FIELDS as readonly string[]).includes(value);
}

/** Return GFM task-list checkboxes in document order, skipping code blocks and prose comments. */
export function findMarkdownCheckboxes(source: string): MarkdownCheckboxItem[] {
	const { text, mapOffset } = stripProseCommentsWithMap(source);
	const items: MarkdownCheckboxItem[] = [];
	// Use the preview's GFM grammar. Tokens point at the original mark even for
	// indented and quoted lists, before mdast removes the marker from the paragraph.
	fromMarkdown(text, {
		extensions: [literalHtml, gfm()],
		mdastExtensions: [
			...gfmFromMarkdown(),
			{
				enter: {
					taskListCheck(token) {
						const offset = token.start.offset + 1;
						items.push({
							index: items.length,
							checked: /[xX]/.test(text.charAt(offset)),
							markOffset: mapOffset(offset),
						});
					},
				},
			},
		],
	});
	return items;
}

/**
 * Toggle the checkbox at sequential `index` while leaving every other byte in `source` unchanged.
 * Throws `RecordRefusedError` if `index` is invalid or out of range.
 */
export function toggleMarkdownCheckbox(
	source: string,
	index: number,
	checked: boolean,
): { changed: boolean; source: string } {
	if (!Number.isInteger(index) || index < 0) {
		throw new RecordRefusedError("Checkbox index must be a non-negative integer.");
	}
	const item = findMarkdownCheckboxes(source)[index];
	if (!item) {
		throw new RecordRefusedError(`Checkbox #${index + 1} was not found in the current Markdown.`);
	}
	const currentMark = source[item.markOffset];
	if (currentMark !== " " && currentMark !== "\t" && currentMark !== "x" && currentMark !== "X") {
		throw new RecordRefusedError(`Checkbox #${index + 1} could not be mapped to the Markdown source.`);
	}
	if (item.checked === checked) {
		return { changed: false, source };
	}
	const nextMark = checked ? "x" : " ";
	return {
		changed: true,
		source: `${source.slice(0, item.markOffset)}${nextMark}${source.slice(item.markOffset + 1)}`,
	};
}
