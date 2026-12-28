import type { TaskDetail } from "../../core/task-detail.ts";
import type { Decision, DevKitConfig, Document, Milestone, Task } from "../../types/index.ts";

export const BROWSER_SNAPSHOT_ID = "devkit-snapshot";

export type PublishedTaskLinks = Partial<
	Pick<
		TaskDetail,
		| "dependencyGraph"
		| "resolvedDocuments"
		| "resolvedQuestions"
		| "questionDecisionLinks"
		| "resolvedDecisions"
		| "decisionNotices"
	>
>;

export interface BrowserSnapshot {
	version: string;
	architectureMap?: string;
	config: DevKitConfig;
	tasks?: Task[];
	taskLinks?: Record<string, PublishedTaskLinks>;
	archivedDependencyStatuses?: Array<Pick<Task, "id" | "status">>;
	docs?: Document[];
	decisions?: Decision[];
	milestones?: Milestone[];
}

const snapshotJson = globalThis.document?.getElementById(BROWSER_SNAPSHOT_ID)?.textContent;
export const browserSnapshot: BrowserSnapshot | undefined = snapshotJson ? JSON.parse(snapshotJson) : undefined;
