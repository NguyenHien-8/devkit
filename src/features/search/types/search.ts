import type { LabelMatchMode } from "../../../shared/types/index.ts";
import type { Decision } from "../../decisions/types/decisions.ts";
import type { Document } from "../../documents/types/documents.ts";
import type { Task } from "../../tasks/types/tasks.ts";
export type SearchResultType = "task" | "document" | "decision";

export type SearchPriorityFilter = string;

export interface SearchMatch {
	key?: string;
	indices: Array<[number, number]>;
	value?: unknown;
}

export interface SearchFilters {
	needsFeedback?: boolean;
	status?: string | string[];
	excludeStatus?: string | string[];
	type?: string | string[];
	priority?: SearchPriorityFilter | SearchPriorityFilter[];
	assignee?: string | string[];
	labels?: string | string[];
	/** Defaults to "any"; callers passing an explicitly typed label list use "all". */
	labelMatch?: LabelMatchMode;
	modifiedFiles?: string | string[];
}

export interface SearchOptions {
	query?: string;
	limit?: number;
	types?: SearchResultType[];
	filters?: SearchFilters;
}

export interface TaskSearchResult {
	type: "task";
	score: number | null;
	task: Task;
	matches?: SearchMatch[];
}

export interface DocumentSearchResult {
	type: "document";
	score: number | null;
	document: Document;
	matches?: SearchMatch[];
}

export interface DecisionSearchResult {
	type: "decision";
	score: number | null;
	decision: Decision;
	matches?: SearchMatch[];
}

export type SearchResult = TaskSearchResult | DocumentSearchResult | DecisionSearchResult;
