import type { Decision } from "../../../decisions/types/decisions.ts";
import type { Document } from "../../../documents/types/documents.ts";
import type { Milestone } from "../../../milestones/types/milestones.ts";
import type { DevKitConfig } from "../../../settings/types/settings.ts";
import type { TaskDetail } from "../../../tasks/domain/task-detail.ts";
import type { Task } from "../../../tasks/types/tasks.ts";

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

export interface PublishedProject {
	id: string;
	parentId?: string;
	snapshot: BrowserSnapshot;
}

export interface BrowserSnapshot {
	revision?: string;
	capabilities?: { browseProjects: boolean; write: false; manageProjects: false };
	workspace?: { projects: PublishedProject[] };
	drafts?: Task[];
	version: string;
	architectureMap?: string;
	architectureDigest?: string;
	config: DevKitConfig;
	tasks?: Task[];
	taskLinks?: Record<string, PublishedTaskLinks>;
	archivedDependencyStatuses?: Array<Pick<Task, "id" | "status">>;
	docs?: Document[];
	decisions?: Decision[];
	milestones?: Milestone[];
}

export function projectSnapshot(publication: BrowserSnapshot | undefined, id?: string) {
	if (!publication || !id || id === ".") return publication;
	const project = publication.workspace?.projects.find((project) => project.id === id);
	if (!project || project.snapshot.revision !== publication.revision)
		throw new Error("Project unavailable in this publication");
	return project.snapshot;
}

const snapshotJson = globalThis.document?.getElementById(BROWSER_SNAPSHOT_ID)?.textContent;
export const browserSnapshot: BrowserSnapshot | undefined = snapshotJson ? JSON.parse(snapshotJson) : undefined;
