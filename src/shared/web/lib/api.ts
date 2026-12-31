import type { GromaStatusResponse } from "../../../features/architecture/types/groma.ts";
import { findDecisionById } from "../../../features/decisions/domain/decision-id.ts";
import {
	buildDecisionLineage,
	resolveDecisionCapabilities,
} from "../../../features/decisions/domain/decision-lifecycle.ts";
import type {
	Decision,
	DecisionCapabilities,
	DecisionCreateInput,
	DecisionLineage,
	DecisionSupersedeResult,
	DecisionSupersedeTarget,
	DecisionUpdateInput,
} from "../../../features/decisions/types/decisions.ts";
import { findDocumentBySelector } from "../../../features/documents/domain/document-id.ts";
import { resolveDocumentCapabilities } from "../../../features/documents/domain/document-lifecycle.ts";
import type {
	Document,
	DocumentAdoptInput,
	DocumentCapabilities,
	DocumentCreateInput,
	DocumentSelectorKind,
	DocumentUpdateInput,
	ManagedDocument,
} from "../../../features/documents/types/documents.ts";
import {
	type BrowserSnapshot,
	browserSnapshot,
	projectSnapshot,
} from "../../../features/export/web/lib/browser-snapshot.ts";
import type { ArchivedMilestoneRow, MilestoneRow } from "../../../features/milestones/services/milestone-progress.ts";
import type { Milestone } from "../../../features/milestones/types/milestones.ts";
import {
	type DemotionFailureCause,
	type MutationProgressState,
	type MutationStateKey,
	readMutationDemotionCause,
	readMutationState,
} from "../../../features/records/domain/mutation-state.ts";
import type { RecordBacklinks, SavedAsset } from "../../../features/records/types/records.ts";
import {
	configuredWorkflowStatuses,
	parseSearchTypes,
	searchQueryForBrowser,
} from "../../../features/search/domain/search-filters.ts";
import { SearchIndex } from "../../../features/search/services/search-service.ts";
import type { SearchPriorityFilter, SearchResult, SearchResultType } from "../../../features/search/types/search.ts";
import type { DevKitConfig } from "../../../features/settings/types/settings.ts";
import {
	computeBrowserSnapshotStatistics,
	type StatisticsSnapshot,
} from "../../../features/statistics/domain/statistics.ts";
import {
	resolveTaskDecisionLinks,
	type TaskCorpus,
	type TaskDetail,
	toTaskDetail,
	withReadiness,
} from "../../../features/tasks/domain/task-detail.ts";
import { resolveTaskById } from "../../../features/tasks/domain/task-id.ts";
import type { VacatedIdCleanupReport } from "../../../features/tasks/domain/task-links.ts";
import type { TaskReference } from "../../../features/tasks/domain/task-references.ts";
import type {
	DuplicateRepairPlan,
	DuplicateRepairResult,
} from "../../../features/tasks/services/duplicate-task-repair.ts";
import type {
	Task,
	TaskCreateInput,
	TaskRecordState,
	TaskStatus,
	TaskUpdateInput,
} from "../../../features/tasks/types/tasks.ts";
import type { WorkspaceProjectCounts, WorkspaceProjectData } from "../../../features/workspaces/services/workspace.ts";
import { projectPageBase } from "../../../features/workspaces/web/lib/workspace.ts";
import type { MarkdownCheckboxUpdate, TaskMarkdownCheckboxUpdate } from "../../../infrastructure/markdown/task-list.ts";
import { DEFAULT_DECISION_STATUSES } from "../../constants/index.ts";
import { isAmbiguousIdError, RecordRefusedError } from "../../entity-id.ts";
import { overviewTaskCounts } from "../../terminal-status.ts";
import { sessionFetch } from "./browser-session";

const API_BASE = "/api";

export type BrowserTaskDetail = Omit<TaskDetail, "revision"> & {
	/** Absent on a published site, where nobody can edit. */
	revision?: string;
	recordState?: TaskRecordState;
	resolvedReferences?: TaskReference[];
	linkChanges?: VacatedIdCleanupReport;
};

function documentEndpoint(selector: string, kind: DocumentSelectorKind, action = ""): string {
	if (kind === "file") {
		return `${API_BASE}/document-files${action}?${new URLSearchParams({ path: selector })}`;
	}
	return `${API_BASE}/docs/${encodeURIComponent(selector)}${action}`;
}

export interface ReorderTaskPayload {
	taskId: string;
	targetStatus: string;
	force?: boolean;
	orderedTaskIds: string[];
	targetMilestone?: string | null;
}

export interface MoveTasksPayload {
	taskIds: string[];
	targetStatus: string;
	force?: boolean;
	targetMilestone?: string | null;
}

export interface MoveTasksResult {
	success: boolean;
	tasks: Task[];
	changedTasks: Task[];
	failures: Array<{ taskId: string; reason: string }>;
}

/**
 * Read the marker the server forwards when a mutation failed after the record had already moved.
 * The view converges on what happened instead of offering a retry of a move that already ran.
 */
function isServerFailureError(error: unknown): error is ApiError {
	return error instanceof ApiError && error.status !== undefined && error.status >= 500;
}

export function readMovedFailureState(error: unknown, key: MutationStateKey): MutationProgressState | null {
	if (!isServerFailureError(error)) return null;
	return readMutationState(error, key) ?? null;
}

export function readDemotionFailureCause(error: unknown): DemotionFailureCause | null {
	if (!isServerFailureError(error)) return null;
	return readMutationDemotionCause(error) ?? null;
}

/** Links changed by a move or deletion, including any records that could not be updated. */
export interface RecordVacancyResponse extends VacatedIdCleanupReport {
	success: boolean;
}

/** A deleted milestone. The report names the tasks and drafts that lost it and those that keep it. */
export interface MilestoneDeleteResponse extends VacatedIdCleanupReport {
	success: boolean;
	milestone?: Milestone | null;
	message?: string;
}

export type TaskUpdateRequest = Omit<Partial<Task>, "milestone" | "dueDate"> &
	Pick<TaskUpdateInput, "askQuestion" | "answerQuestion" | "takeOver" | "force" | "workspaceMove"> & {
		expectedRevision?: string;
		milestone?: string | null;
		dueDate?: string | null;
		commentsAppend?: string[];
		author?: string;
	};

export interface InitializationStatus {
	defaultProjectName: string;
	initialized: boolean;
	projectPath: string;
	devkitDirectory?: string | null;
	devkitDirectorySource?: "devkit" | ".devkit" | "custom" | null;
	configLocation?: "folder" | "root" | null;
	rootConfigPath?: string | null;
}

// Enhanced error types for better error handling
export class ApiError extends Error {
	constructor(
		message: string,
		public status?: number,
		public code?: string,
		public data?: unknown,
	) {
		super(message);
		this.name = "ApiError";
	}

	static fromResponse(response: Response, data?: unknown): ApiError {
		const errorMessage =
			typeof data === "object" && data !== null && "error" in data ? (data as { error?: unknown }).error : undefined;
		const message =
			typeof errorMessage === "string" && errorMessage.trim().length > 0
				? errorMessage
				: `HTTP ${response.status}: ${response.statusText}`;
		return new ApiError(message, response.status, response.statusText, data);
	}
}

/** A 409 answer can name its reason in `code`. */
function hasConflictCode(error: unknown, code: string): boolean {
	return (
		error instanceof ApiError &&
		error.status === 409 &&
		!!error.data &&
		typeof error.data === "object" &&
		"code" in error.data &&
		error.data.code === code
	);
}

export function isCompletionConflict(error: unknown): boolean {
	return hasConflictCode(error, "UNCHECKED_CRITERIA");
}

/** The server refused to save a record because it has changed since the page read it. */
export function isRecordChangedError(error: unknown): boolean {
	return hasConflictCode(error, "RECORD_CHANGED");
}

export class NetworkError extends Error {
	constructor(message = "Network request failed") {
		super(message);
		this.name = "NetworkError";
	}
}

/** Builds an ApiError that keeps the server's message when the response body carries one. */
async function toApiError(response: Response, fallbackMessage: string): Promise<ApiError> {
	const data = await response.json().catch(() => undefined);
	const serverMessage = typeof data === "object" && data !== null ? (data as { error?: unknown }).error : undefined;
	const message =
		typeof serverMessage === "string" && serverMessage.trim().length > 0 ? serverMessage : fallbackMessage;
	return new ApiError(message, response.status, response.statusText, data);
}

/** Reading a document or decision answers 409 only when an ID matches more than one file. */
export function isAmbiguousIdConflict(error: unknown): error is ApiError {
	return error instanceof ApiError && error.status === 409;
}

function requirePublishedRecord<T>(find: () => T | null, label: string): T {
	let record: T | null;
	try {
		record = find();
	} catch (error) {
		if (isAmbiguousIdError(error)) throw new ApiError(error.message, 409);
		throw error;
	}
	if (record === null) throw new ApiError(`${label} not found`, 404);
	return record;
}

export interface BrowserSearchOptions {
	includeReadiness?: boolean;
	query?: string;
	types?: SearchResultType[];
	status?: string | string[];
	excludeStatus?: string | string[];
	priority?: SearchPriorityFilter | SearchPriorityFilter[];
	assignee?: string | string[];
	labels?: string[];
	modifiedFiles?: string[];
	limit?: number;
}

function requireSnapshot(snapshot: StatisticsSnapshot): StatisticsSnapshot {
	if (snapshot?.schemaVersion !== 2) throw new Error("Unsupported statistics snapshot. Expected schema 2.");
	return snapshot;
}

function searchValues(values: string | string[] = []): string[] {
	return Array.isArray(values) ? values : [values];
}

function trimmedSearchValues(values?: string | string[]): string[] {
	return searchValues(values)
		.map((value) => value.trim())
		.filter(Boolean);
}

function appendSearchValues(params: URLSearchParams, name: string, values: string[]): void {
	for (const value of values) {
		params.append(name, value);
	}
}

function publishedStatuses(config: DevKitConfig): string[] {
	return configuredWorkflowStatuses(config);
}

function publishedDecisionStatuses(config: DevKitConfig): string[] {
	return config.decisionStatuses?.length ? config.decisionStatuses : [...DEFAULT_DECISION_STATUSES];
}

export interface ProjectRecordScope {
	id: string;
	treePath: string;
	projectName: string;
}

export type DocumentWithDetail = Document & {
	capabilities?: DocumentCapabilities;
	referencedBy?: RecordBacklinks;
	projectScope?: ProjectRecordScope;
};

export type DecisionWithDetail = Decision & {
	capabilities?: DecisionCapabilities;
	lineage?: DecisionLineage;
	referencedBy?: RecordBacklinks;
	projectScope?: ProjectRecordScope;
};

export interface WorkspaceRecordIndex {
	docs: DocumentWithDetail[];
	decisions: DecisionWithDetail[];
	statuses: string[];
}

interface RequestConfig {
	workspaceRecords?: boolean;
	projectId?: string;
	retries?: number;
	timeout?: number;
	Headers?: Record<string, string>;
}

// Default configuration
const DEFAULT_CONFIG: RequestConfig = {
	retries: 3,
	timeout: 10000,
};

/** Both task-list readiness and the detail graph use exactly the records the publisher shared. */
function publishedTaskCorpus(snapshot: BrowserSnapshot): TaskCorpus {
	return {
		tasks: snapshot.tasks ?? [],
		archivedTasks: snapshot.archivedDependencyStatuses ?? [],
		statuses: snapshot.config.statuses,
	};
}

function toPublishedTaskDetail(task: Task, corpus: TaskCorpus, snapshot: BrowserSnapshot): BrowserTaskDetail {
	const detail = toTaskDetail(task, corpus, {
		readOnly: true,
		isDraft: snapshot.drafts?.includes(task),
		milestones: snapshot.milestones,
	});
	const links =
		snapshot.taskLinks?.[task.id] ?? resolveTaskDecisionLinks(task, detail.capabilities, snapshot.decisions ?? [], []);
	return { ...detail, ...links };
}

function resolveRouteBase(config: RequestConfig): string {
	if (config.projectId) return projectPageBase(config.projectId);
	if (config.workspaceRecords) return "/workspace";
	return "";
}

export class ApiClient {
	private readonly config: RequestConfig;
	private readonly routeBase: string;
	private readonly snapshotSearch?: SearchIndex;

	constructor(
		config: RequestConfig = {},
		private readonly snapshot = projectSnapshot(browserSnapshot, config.projectId),
	) {
		this.config = { ...DEFAULT_CONFIG, ...config };
		this.routeBase = resolveRouteBase(config);
		if (snapshot) {
			const corpus = publishedTaskCorpus(snapshot);
			this.snapshotSearch = new SearchIndex({
				tasks: withReadiness(corpus.tasks, corpus),
				documents: snapshot.docs ?? [],
				decisions: snapshot.decisions ?? [],
			});
		}
	}

	private async fetchLive(url: string, options?: RequestInit): Promise<Response> {
		if (this.snapshot) throw new ApiError("This operation is unavailable in a static export.", 405);
		return sessionFetch(this.routeBase + url, options);
	}

	// Enhanced fetch with retry logic and better error handling
	private async fetchWithRetry(url: string, options: RequestInit = {}, retriesOverride?: number): Promise<Response> {
		const { retries: configuredRetries = 3, timeout = 10000 } = this.config;
		const retries = retriesOverride ?? configuredRetries;
		let lastError: Error | undefined;

		for (let attempt = 0; attempt <= retries; attempt++) {
			try {
				// Add timeout to the request
				const controller = new AbortController();
				const timeoutId = setTimeout(() => controller.abort(), timeout);

				const response = await this.fetchLive(url, {
					...options,
					signal: controller.signal,
					headers: {
						"Content-Type": "application/json",
						...options.headers,
					},
				}).finally(() => clearTimeout(timeoutId));

				if (!response.ok) {
					let errorData: unknown = null;
					try {
						errorData = await response.json();
					} catch {
						// Ignore JSON parse errors for error data
					}
					throw ApiError.fromResponse(response, errorData);
				}

				return response;
			} catch (error) {
				lastError = error as Error;

				// Don't retry on client errors (4xx) or specific cases
				if (error instanceof ApiError && error.status && error.status >= 400 && error.status < 500) {
					throw error;
				}

				// For network errors or server errors, retry with exponential backoff
				if (attempt < retries) {
					const delay = Math.min(1000 * 2 ** attempt, 10000);
					await new Promise((resolve) => setTimeout(resolve, delay));
				}
			}
		}

		// If we get here, every attempt failed. The message counts the attempts only when there were several.
		if (lastError instanceof ApiError) {
			throw lastError;
		}
		const attempts = retries > 0 ? ` after ${retries + 1} attempts` : "";
		throw new NetworkError(`Request failed${attempts}: ${lastError?.message}`);
	}

	private async fetchWithoutRetry(url: string, options: RequestInit = {}): Promise<Response> {
		return await this.fetchWithRetry(url, options, 0);
	}

	// Helper method for JSON responses
	private async postJsonOnce<T>(url: string, body?: object): Promise<T> {
		const response = await this.fetchWithoutRetry(url, {
			method: "POST",
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		});
		return response.json();
	}

	private async fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
		const response = await this.fetchWithRetry(url, options);
		return response.json();
	}
	async fetchTasks(options?: {
		search?: string;
		status?: string;
		excludeStatus?: string | string[];
		assignee?: string;
		parent?: string;
		priority?: SearchPriorityFilter;
		labels?: string[];
		state?: TaskRecordState;
		crossBranch?: boolean;
	}): Promise<Task[]> {
		const params = new URLSearchParams();
		if (options?.search) params.set("search", options.search);
		if (options?.state && options.state !== "active") params.append("state", options.state);
		if (options?.status) params.append("status", options.status);
		if (options?.excludeStatus) {
			const statuses = Array.isArray(options.excludeStatus) ? options.excludeStatus : [options.excludeStatus];
			for (const status of statuses) {
				if (status && status.trim().length > 0) {
					params.append("excludeStatus", status.trim());
				}
			}
		}
		if (options?.assignee) params.append("assignee", options.assignee);
		if (options?.parent) params.append("parent", options.parent);
		if (options?.priority) params.append("priority", options.priority);
		if (options?.labels) {
			for (const label of options.labels) {
				if (label && label.trim().length > 0) {
					params.append("label", label.trim());
				}
			}
		}
		// Default to true for cross-branch loading to match TUI behavior
		if (options?.crossBranch !== false) params.append("crossBranch", "true");

		return this.fetchJson<Task[]>(`${API_BASE}/tasks${params.size ? `?${params}` : ""}`);
	}

	async search({
		query,
		types,
		limit,
		includeReadiness,
		...filters
	}: BrowserSearchOptions = {}): Promise<SearchResult[]> {
		if (this.snapshot && this.snapshotSearch) {
			const options = { ...filters, limit, type: types, modifiedFile: filters.modifiedFiles };
			try {
				const parsed = searchQueryForBrowser(options, this.snapshot.config, parseSearchTypes(options));
				return this.snapshotSearch.search({ query, ...parsed });
			} catch (error) {
				if (error instanceof RecordRefusedError) throw new ApiError(error.message, 400);
				throw error;
			}
		}

		const params = new URLSearchParams();
		if (includeReadiness) params.set("includeReadiness", "true");
		if (query) params.set("query", query);
		appendSearchValues(params, "type", types ?? []);
		appendSearchValues(params, "status", searchValues(filters.status));
		appendSearchValues(params, "excludeStatus", trimmedSearchValues(filters.excludeStatus));
		appendSearchValues(params, "priority", searchValues(filters.priority));
		appendSearchValues(params, "assignee", trimmedSearchValues(filters.assignee));
		appendSearchValues(params, "label", trimmedSearchValues(filters.labels));
		appendSearchValues(params, "modifiedFile", trimmedSearchValues(filters.modifiedFiles));
		if (limit !== undefined) params.set("limit", String(limit));

		return this.fetchJson<SearchResult[]>(`${API_BASE}/search${params.size ? `?${params}` : ""}`);
	}

	/** Reads one task through the detail path, so the response already carries its dependency graph. */
	async fetchTask(id: string): Promise<BrowserTaskDetail> {
		if (this.snapshot) {
			const corpus = publishedTaskCorpus(this.snapshot);
			const result = resolveTaskById(
				this.snapshot.drafts ? [...corpus.tasks, ...this.snapshot.drafts] : corpus.tasks,
				id,
			);
			switch (result.status) {
				case "found":
					return toPublishedTaskDetail(result.task, corpus, this.snapshot);
				case "invalid":
					throw new ApiError(`Invalid task ID: ${id}`, 400);
				case "ambiguous":
					throw new ApiError(`Task ID ${id} is ambiguous.`, 409);
				case "not-found":
					throw new ApiError(`Task ${id} not found`, 404);
			}
		}
		return this.fetchJson<BrowserTaskDetail>(`${API_BASE}/task/${encodeURIComponent(id)}`);
	}

	async createTask(task: Omit<Task, "id" | "createdDate"> & Pick<TaskCreateInput, "force">): Promise<Task> {
		return this.fetchJson<Task>(`${API_BASE}/tasks`, {
			method: "POST",
			body: JSON.stringify(task),
		});
	}

	/** Answers with the saved task as `fetchTask` reads it, so the fields derived from it stay in place. */
	async updateTask(id: string, updates: TaskUpdateRequest): Promise<BrowserTaskDetail> {
		const url = `${API_BASE}/tasks/${encodeURIComponent(id)}`;
		const request = { method: "PUT", body: JSON.stringify(updates) };
		// A lost response can follow a successful write. Repeating an ask would create a second question.
		if (updates.askQuestion || updates.answerQuestion || updates.assignee)
			return (await this.fetchWithoutRetry(url, request)).json();
		return this.fetchJson<BrowserTaskDetail>(url, request);
	}

	async toggleTaskCheckbox(id: string, payload: TaskMarkdownCheckboxUpdate): Promise<BrowserTaskDetail> {
		return this.postJsonOnce(`${API_BASE}/tasks/${encodeURIComponent(id)}/toggle-checkbox`, payload);
	}

	async reorderTask(payload: ReorderTaskPayload): Promise<{ success: boolean; task: Task; changedTasks: Task[] }> {
		return this.fetchJson<{ success: boolean; task: Task; changedTasks: Task[] }>(`${API_BASE}/tasks/reorder`, {
			method: "POST",
			body: JSON.stringify(payload),
		});
	}

	async moveTasks(payload: MoveTasksPayload): Promise<MoveTasksResult> {
		return this.fetchJson<MoveTasksResult>(`${API_BASE}/tasks/move`, {
			method: "POST",
			body: JSON.stringify(payload),
		});
	}

	// Not retried, for the same reason demote is not: the second attempt would target a task the
	// first attempt already archived, and its "not found" would replace the real outcome.
	async archiveTask(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/tasks/${encodeURIComponent(id)}/archive`, {
			method: "POST",
		});
	}

	async restoreTask(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/tasks/${encodeURIComponent(id)}/restore`, {
			method: "POST",
		});
	}

	async deleteTask(id: string, options?: { force?: boolean }): Promise<RecordVacancyResponse> {
		const query = options?.force ? "?force=true" : "";
		return this.postJsonOnce(`${API_BASE}/tasks/${encodeURIComponent(id)}/delete${query}`);
	}

	async demoteTask(id: string): Promise<RecordVacancyResponse> {
		return this.postJsonOnce(`${API_BASE}/tasks/${encodeURIComponent(id)}/demote`);
	}

	async fetchDrafts(options?: { archived?: boolean }): Promise<Task[]> {
		if (this.snapshot) return options?.archived ? [] : (this.snapshot.drafts ?? []);
		const query = options?.archived ? "?archived=true" : "";
		const response = await this.fetchLive(`${API_BASE}/drafts${query}`);
		if (!response.ok) throw new Error(`Failed to load drafts: ${response.statusText}`);
		return response.json();
	}

	async promoteDraft(id: string, force = false): Promise<RecordVacancyResponse> {
		const query = force ? "?force=true" : "";
		const response = await this.fetchLive(`${API_BASE}/drafts/${encodeURIComponent(id)}/promote${query}`, {
			method: "POST",
		});
		if (!response.ok) {
			const data = await response.json().catch(() => undefined);
			throw new ApiError(`Failed to promote draft: ${response.statusText}`, response.status, response.statusText, data);
		}
		return response.json();
	}

	async restoreDraft(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/drafts/${encodeURIComponent(id)}/restore`, {
			method: "POST",
		});
	}

	async deleteDraft(id: string): Promise<RecordVacancyResponse> {
		return this.postJsonOnce(`${API_BASE}/drafts/${encodeURIComponent(id)}/delete`);
	}

	async getCleanupPreview(age: number): Promise<{
		count: number;
		tasks: Array<{ id: string; title: string; updatedDate?: string; createdDate: string }>;
	}> {
		return this.fetchJson<{
			count: number;
			tasks: Array<{ id: string; title: string; updatedDate?: string; createdDate: string }>;
		}>(`${API_BASE}/tasks/cleanup?age=${age}`);
	}

	/**
	 * Archive the tasks a cleanup preview showed, and only those. The server skips a task that has left
	 * the board or the final status since the preview.
	 */
	async executeCleanup(
		taskIds: string[],
	): Promise<{ success: boolean; movedCount: number; totalCount: number; message: string; failedTasks?: string[] }> {
		return this.fetchJson<{
			success: boolean;
			movedCount: number;
			totalCount: number;
			message: string;
			failedTasks?: string[];
		}>(`${API_BASE}/tasks/cleanup/execute`, {
			method: "POST",
			body: JSON.stringify({ taskIds }),
		});
	}

	async updateTaskStatus(id: string, status: TaskStatus): Promise<Task> {
		return this.updateTask(id, { status });
	}

	async fetchDuplicateTaskRepairPlan(): Promise<DuplicateRepairPlan> {
		return await this.fetchJson<DuplicateRepairPlan>(`${API_BASE}/tasks/duplicates`);
	}

	async repairDuplicateTaskIds(fingerprint: string): Promise<DuplicateRepairResult> {
		return await this.fetchJson<DuplicateRepairResult>(`${API_BASE}/tasks/duplicates`, {
			method: "POST",
			body: JSON.stringify({ fingerprint }),
		});
	}

	private async readLive<T>(path: string, message: string): Promise<T> {
		const response = await this.fetchLive(`${API_BASE}/${path}`);
		if (!response.ok) throw new Error(message);
		return response.json();
	}

	private async readRecords<T>(kind: "docs" | "decisions", archived?: boolean): Promise<T[]> {
		const query = archived ? "?archived=true" : "";
		const response = await this.fetchLive(`${API_BASE}/${kind}${query}`);
		if (!response.ok)
			throw await toApiError(response, kind === "docs" ? "Failed to fetch documents" : "Failed to fetch decisions");
		return response.json();
	}

	private async writeMilestone<T>(
		path: string,
		method: "POST" | "PUT" | "DELETE",
		action: string,
		payload?: object,
	): Promise<T> {
		const response = await this.fetchLive(`${API_BASE}/milestones${path}`, {
			method,
			...(payload === undefined
				? {}
				: { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
		});
		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || `Failed to ${action} milestone`);
		}
		return response.json();
	}

	async fetchStatuses(): Promise<string[]> {
		if (this.snapshot) return publishedStatuses(this.snapshot.config);
		return this.readLive("statuses", "Failed to fetch statuses");
	}

	async fetchConfig(): Promise<DevKitConfig> {
		if (this.snapshot) return this.snapshot.config;
		return this.readLive("config", "Failed to fetch config");
	}

	async updateConfig(config: DevKitConfig): Promise<DevKitConfig> {
		const response = await this.fetchLive(`${API_BASE}/config`, {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(config),
		});
		if (!response.ok) {
			throw new Error("Failed to update config");
		}
		return response.json();
	}

	async fetchDocs(options?: { archived?: boolean }): Promise<DocumentWithDetail[]> {
		if (this.snapshot) {
			return options?.archived ? [] : (this.snapshot.docs ?? []);
		}
		return this.readRecords("docs", options?.archived);
	}

	async fetchDoc(selector: string, kind: DocumentSelectorKind = "managed"): Promise<DocumentWithDetail> {
		if (this.snapshot) {
			const docs = this.snapshot.docs ?? [];
			const doc = requirePublishedRecord(
				() => findDocumentBySelector(docs, selector, (item) => item.path ?? item.title, kind),
				"Document",
			);
			return {
				...doc,
				capabilities: resolveDocumentCapabilities(doc, true),
			};
		}
		const response = await this.fetchLive(documentEndpoint(selector, kind));
		if (!response.ok) {
			throw await toApiError(response, "Failed to fetch document");
		}
		return response.json();
	}

	async adoptDocumentFile(path: string, input: DocumentAdoptInput = {}): Promise<ManagedDocument> {
		return this.postJsonOnce(documentEndpoint(path, "file", "/adopt"), input);
	}

	private async writeRecord(url: string, method: "POST" | "PUT", body: unknown, failure: string) {
		const response = await this.fetchLive(url, {
			method,
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		if (!response.ok) throw await toApiError(response, failure);
		return response;
	}
	async updateDoc(
		selector: string,
		changes: Omit<DocumentUpdateInput, "id" | "selectorKind">,
		kind: DocumentSelectorKind = "managed",
	): Promise<Document> {
		const response = await this.writeRecord(
			documentEndpoint(selector, kind),
			"PUT",
			changes,
			"Failed to update document",
		);
		return response.json();
	}

	async toggleDocCheckbox(
		selector: string,
		payload: MarkdownCheckboxUpdate,
		kind: DocumentSelectorKind = "managed",
	): Promise<Document> {
		return this.postJsonOnce(documentEndpoint(selector, kind, "/toggle-checkbox"), payload);
	}

	async createDoc(input: DocumentCreateInput): Promise<Document> {
		const response = await this.writeRecord(`${API_BASE}/docs`, "POST", input, "Failed to create document");
		return response.json();
	}

	// Archive is not retried, for the reason task archive is not: the second attempt would target a
	// record the first attempt already archived, and its refusal would replace the real outcome.
	async archiveDoc(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/docs/${encodeURIComponent(id)}/archive`, { method: "POST" });
	}

	async restoreDoc(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/docs/${encodeURIComponent(id)}/restore`, { method: "POST" });
	}

	async deleteDoc(id: string): Promise<RecordVacancyResponse> {
		return this.postJsonOnce(`${API_BASE}/docs/${encodeURIComponent(id)}/delete`);
	}

	async moveDocumentToWorkspace(id: string): Promise<ManagedDocument> {
		return this.postJsonOnce(`${API_BASE}/docs/${encodeURIComponent(id)}/move-to-workspace`);
	}

	async demoteWorkspaceDocument(
		id: string,
		projectId?: string,
	): Promise<{ document: ManagedDocument; projectId: string }> {
		return this.postJsonOnce(`${API_BASE}/docs/${encodeURIComponent(id)}/demote`, projectId ? { projectId } : {});
	}

	async archiveDecision(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/archive`, { method: "POST" });
	}

	async restoreDecision(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/restore`, { method: "POST" });
	}

	async deleteDecision(id: string): Promise<RecordVacancyResponse> {
		return this.postJsonOnce(`${API_BASE}/decisions/${encodeURIComponent(id)}/delete`);
	}

	async uploadAsset(file: File | Blob, filename?: string): Promise<SavedAsset> {
		const form = new FormData();
		const resolvedName = filename ?? ("name" in file && typeof file.name === "string" ? file.name : "asset");
		form.append("file", file, resolvedName);
		form.append("filename", resolvedName);
		const response = await this.fetchLive(`${API_BASE}/assets`, {
			method: "POST",
			body: form,
		});
		if (!response.ok) {
			throw await toApiError(response, "Failed to upload asset");
		}
		return response.json();
	}

	/**
	 * The text of a file of the project, by its path from the project root, for the file viewer. A file the viewer does
	 * not show (outside the project, missing, binary, too large) rejects with the server's message.
	 */
	async fetchProjectFile(path: string): Promise<{ path: string; content: string }> {
		return this.fetchJson<{ path: string; content: string }>(
			`${API_BASE}/project-file?path=${encodeURIComponent(path)}`,
		);
	}

	// Opening a file in the editor is never retried: a second attempt would start a second editor. When the editor
	// cannot be started, the ApiError carries the server's reason and, in its data, the path to copy.
	async openProjectFileInEditor(path: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/project-file/open-in-editor`, {
			method: "POST",
			body: JSON.stringify({ path }),
		});
	}

	async openDocumentInEditor(selector: string, kind: DocumentSelectorKind = "managed"): Promise<void> {
		await this.fetchWithoutRetry(documentEndpoint(selector, kind, "/open-in-editor"), { method: "POST" });
	}

	async openDecisionInEditor(id: string): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/decisions/${encodeURIComponent(id)}/open-in-editor`, {
			method: "POST",
		});
	}

	async fetchDecisions(options?: { archived?: boolean }): Promise<DecisionWithDetail[]> {
		if (this.snapshot) {
			return options?.archived ? [] : (this.snapshot.decisions ?? []);
		}
		return this.readRecords("decisions", options?.archived);
	}

	async fetchDecision(id: string): Promise<DecisionWithDetail> {
		if (this.snapshot) {
			const decisions = this.snapshot.decisions ?? [];
			const decision = requirePublishedRecord(
				() => findDecisionById(decisions, id, (item) => item.path ?? item.title),
				"Decision",
			);
			return {
				...decision,
				capabilities: resolveDecisionCapabilities(decision, publishedDecisionStatuses(this.snapshot.config), true),
				lineage: buildDecisionLineage(decision, decisions),
			};
		}
		const response = await this.fetchLive(`${API_BASE}/decisions/${encodeURIComponent(id)}`);
		if (!response.ok) {
			throw await toApiError(response, "Failed to fetch decision");
		}
		return response.json();
	}

	async acceptDecision(id: string): Promise<Decision> {
		return this.postJsonOnce(`${API_BASE}/decisions/${encodeURIComponent(id)}/accept`);
	}

	async rejectDecision(id: string): Promise<Decision> {
		return this.postJsonOnce(`${API_BASE}/decisions/${encodeURIComponent(id)}/reject`);
	}

	async supersedeDecision(id: string, target: DecisionSupersedeTarget): Promise<DecisionSupersedeResult> {
		return this.postJsonOnce(`${API_BASE}/decisions/${encodeURIComponent(id)}/supersede`, target);
	}

	async updateDecision(id: string, input: DecisionUpdateInput): Promise<void> {
		await this.writeRecord(
			`${API_BASE}/decisions/${encodeURIComponent(id)}`,
			"PUT",
			input,
			"Failed to update decision",
		);
	}

	async fetchWorkspaceRecordIndex(options?: {
		archived?: boolean;
		scope?: "own" | "all";
	}): Promise<WorkspaceRecordIndex> {
		const params = new URLSearchParams();
		if (options?.archived) params.set("archived", "true");
		if (options?.scope) params.set("scope", options.scope);
		return this.fetchJson<WorkspaceRecordIndex>(`${API_BASE}/record-index${params.size ? `?${params}` : ""}`);
	}

	async moveDecisionToWorkspace(id: string): Promise<Decision> {
		return this.postJsonOnce(`${API_BASE}/decisions/${encodeURIComponent(id)}/move-to-workspace`);
	}

	async demoteWorkspaceDecision(id: string, projectId?: string): Promise<{ decision: Decision; projectId: string }> {
		return this.postJsonOnce(`${API_BASE}/decisions/${encodeURIComponent(id)}/demote`, projectId ? { projectId } : {});
	}

	async getDecisionStatuses(): Promise<string[]> {
		if (this.snapshot) return publishedDecisionStatuses(this.snapshot.config);
		return this.fetchJson<string[]>(`${API_BASE}/decision-statuses`);
	}

	async promoteTaskAnswer(
		id: string,
		question: number,
		edits: { title: string; decision: string; answer: number },
	): Promise<Decision> {
		return this.postJsonOnce(`${API_BASE}/tasks/${encodeURIComponent(id)}/promote-answer`, {
			index: question,
			...edits,
		});
	}

	async createDecision(input: DecisionCreateInput): Promise<Decision> {
		const response = await this.writeRecord(`${API_BASE}/decisions`, "POST", input, "Failed to create decision");
		return response.json();
	}

	async fetchMilestones(): Promise<Milestone[]> {
		if (this.snapshot) return this.snapshot.milestones ?? [];
		return this.readLive("milestones", "Failed to fetch milestones");
	}

	async fetchArchivedMilestones(): Promise<Milestone[]> {
		if (this.snapshot) return [];
		return this.readLive("milestones/archived", "Failed to fetch archived milestones");
	}

	/** `linkedProjects` are the choices of the field "Projects", see `projectField` (workspace-milestones.ts). */
	async createMilestone(
		title: string,
		description?: string,
		dueDate?: string,
		linkedProjects?: string[],
	): Promise<Milestone> {
		return this.writeMilestone("", "POST", "create", { title, description, dueDate, linkedProjects });
	}

	/** Without `linkedProjects`, the milestone keeps its links. */
	async updateMilestone(
		id: string,
		title: string,
		dueDate?: string | null,
		linkedProjects?: string[],
	): Promise<{ success: boolean; milestone?: Milestone | null; message?: string }> {
		return this.writeMilestone(`/${encodeURIComponent(id)}`, "PUT", "update", { title, dueDate, linkedProjects });
	}

	async removeMilestone(
		id: string,
		options: { taskHandling?: "clear" | "keep" | "reassign"; reassignTo?: string } = {},
	): Promise<{ success: boolean; message?: string }> {
		return this.writeMilestone(`/${encodeURIComponent(id)}`, "DELETE", "remove", options);
	}

	async archiveMilestone(id: string): Promise<{ success: boolean; milestone?: Milestone | null; message?: string }> {
		return this.writeMilestone(`/${encodeURIComponent(id)}/archive`, "POST", "archive");
	}

	async restoreMilestone(id: string): Promise<{ success: boolean; milestone?: Milestone | null; message?: string }> {
		return this.writeMilestone(`/${encodeURIComponent(id)}/restore`, "POST", "restore");
	}

	async deleteMilestone(id: string): Promise<MilestoneDeleteResponse> {
		return this.writeMilestone(`/${encodeURIComponent(id)}/delete`, "POST", "delete");
	}

	async fetchStatistics(windowDays?: number | "all" | null): Promise<StatisticsSnapshot> {
		const normalizedDays = typeof windowDays === "number" && windowDays > 0 ? Math.floor(windowDays) : null;
		if (this.snapshot) {
			const {
				config,
				tasks = [],
				archivedDependencyStatuses = [],
				milestones = [],
				docs = [],
				decisions = [],
			} = this.snapshot;
			return computeBrowserSnapshotStatistics({
				config: { ...config, statuses: publishedStatuses(config) },
				tasks,
				archivedDependencyStatuses,
				milestones,
				docs,
				decisions,
				windowDays: normalizedDays,
			});
		}
		const query =
			normalizedDays !== null
				? `?days=${encodeURIComponent(String(normalizedDays))}`
				: windowDays === "all"
					? "?days=all"
					: "";
		return requireSnapshot(await this.fetchJson<StatisticsSnapshot>(`${API_BASE}/statistics${query}`));
	}

	async fetchWorkspaceStatistics(options?: {
		scopeId?: string;
		windowDays?: number | "all" | null;
	}): Promise<StatisticsSnapshot> {
		const params = new URLSearchParams();
		if (typeof options?.windowDays === "number" && options.windowDays > 0) {
			params.set("days", String(Math.floor(options.windowDays)));
		} else if (options?.windowDays === "all") {
			params.set("days", "all");
		}
		const base = options?.scopeId ? projectPageBase(options.scopeId) : "/workspace";
		const suffix = params.size ? `?${params}` : "";
		const response = await sessionFetch(`${base}/api/statistics${suffix}`);
		if (!response.ok) throw await toApiError(response, "Failed to fetch workspace statistics");
		return requireSnapshot(await response.json());
	}

	/** The rows of `devkit milestone list` for the workspace, or for the nested workspace `scopeId`. */
	async fetchWorkspaceMilestones(scopeId?: string): Promise<MilestoneRow[]> {
		const query = scopeId ? `?${new URLSearchParams({ scope: scopeId })}` : "";
		return this.fetchJson<MilestoneRow[]>(`/workspace/api/milestones${query}`);
	}

	/** The folders a milestone in this nested workspace can link to. */
	async fetchMilestoneProjectPaths(scope: string): Promise<string[]> {
		const query = new URLSearchParams({ scope, projects: "true" });
		return this.fetchJson<string[]>(`/workspace/api/milestones?${query}`);
	}

	/** The rows of `devkit milestone list --archived` for the same workspace. */
	async fetchArchivedWorkspaceMilestones(scopeId?: string): Promise<ArchivedMilestoneRow[]> {
		const query = new URLSearchParams({ archived: "true", ...(scopeId && { scope: scopeId }) });
		return this.fetchJson<ArchivedMilestoneRow[]>(`/workspace/api/milestones?${query}`);
	}

	async checkStatus(): Promise<InitializationStatus> {
		return this.fetchJson<InitializationStatus>(`${API_BASE}/status`);
	}

	async openProject(): Promise<void> {
		await this.fetchWithoutRetry(`${API_BASE}/open`, { method: "POST" });
	}

	async fetchProjectCounts(includeDraftCount: boolean): Promise<WorkspaceProjectCounts> {
		const query = includeDraftCount ? "records=false&draftCount=true" : "records=false";
		return this.fetchJson<WorkspaceProjectCounts>(`${API_BASE}/overview?${query}`);
	}

	async fetchProjectOverview(): Promise<WorkspaceProjectData> {
		if (this.snapshot) {
			const { config, decisions = [] } = this.snapshot;
			const corpus = publishedTaskCorpus(this.snapshot);
			const { statusCounts, openTasks } = overviewTaskCounts(corpus.tasks, config.statuses);
			return {
				config,
				decisions,
				openTasks,
				statusCounts: [...statusCounts],
				tasks: withReadiness(corpus.tasks, corpus),
				branch: null,
				drafts: this.snapshot.drafts ?? [],
			};
		}
		return this.fetchJson<WorkspaceProjectData>(`${API_BASE}/overview?records=true`);
	}

	async initializeProject(options: {
		projectName: string;
		devkitDirectory?: string;
		devkitDirectorySource?: "devkit" | ".devkit" | "custom";
		configLocation?: "folder" | "root";
		filesystemOnly?: boolean;
		advancedConfig?: {
			checkActiveBranches?: boolean;
			remoteOperations?: boolean;
			activeBranchDays?: number;
			bypassGitHooks?: boolean;
			autoCommit?: boolean;
			zeroPaddedIds?: number;
			taskPrefix?: string;
			defaultPort?: number;
			autoOpenBrowser?: boolean;
		};
	}): Promise<{ success: boolean; projectName: string }> {
		return this.fetchJson<{ success: boolean; projectName: string }>(`${API_BASE}/init`, {
			method: "POST",
			body: JSON.stringify(options),
		});
	}
}

export const apiClient = new ApiClient({}, browserSnapshot);

export async function fetchGromaStatus(projectId?: string): Promise<GromaStatusResponse> {
	const query = projectId ? `?${new URLSearchParams({ project: projectId }).toString()}` : "";
	const response = await sessionFetch(`/api/groma/status${query}`);
	if (!response.ok) {
		throw ApiError.fromResponse(response, await response.json().catch(() => null));
	}
	return (await response.json()) as GromaStatusResponse;
}
