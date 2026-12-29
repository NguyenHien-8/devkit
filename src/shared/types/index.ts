/**
 * How a multi-label filter is combined. Interactive multi-select pickers use "any" so adding a
 * label widens the result set; callers that pass an explicitly typed label list (the CLI
 * `--labels` flag and the MCP `labels` argument) use "all" so every listed label is required.
 */
export type LabelMatchMode = "any" | "all";

/**
 * Entity types in the devkit system.
 * Used for ID generation and prefix resolution.
 */
export enum EntityType {
	Task = "task",
	Draft = "draft",
	Document = "document",
	Decision = "decision",
	Milestone = "milestone",
}

export interface RecordSource {
	/** The hash of the file at `path`, as {@link Task.fileRevision}. */
	fileRevision?: string;
	branch: string;
	commit?: string;
	worktree?: string;
	path: string;
}

export interface ParsedMarkdown {
	frontmatter: Record<string, unknown>;
	content: string;
}
