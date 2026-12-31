import { createContext, type ReactNode, useContext, useMemo } from "react";
import { browserSession } from "../lib/browser-session";
import { ApiClient, apiClient } from "../lib/api.ts";
import {
	type BrowserSnapshot,
	browserSnapshot,
	projectSnapshot,
} from "../../../features/export/web/lib/browser-snapshot.ts";

const fullSections = { drafts: true, tasks: true, docs: true, decisions: true, milestones: true };
const BrowserAccessContext = createContext({
	canWrite: true,
	canBrowseProjects: false,
	canManageProjects: false,
	snapshot: undefined as BrowserSnapshot | undefined,
	workspaceRecords: false,
	sections: fullSections,
	projectId: undefined as string | undefined,
	apiClient,
});

export function BrowserAccessProvider({
	snapshot: input,
	projectId,
	workspaceRecords = false,
	children,
}: {
	snapshot?: BrowserSnapshot;
	projectId?: string;
	workspaceRecords?: boolean;
	children: ReactNode;
}) {
	const snapshot = input ?? projectSnapshot(browserSnapshot, projectId);
	const client = useMemo(() => {
		if (!projectId && !workspaceRecords && snapshot === browserSnapshot) return apiClient;
		return new ApiClient({ projectId, workspaceRecords }, snapshot);
	}, [projectId, workspaceRecords, snapshot]);
	const sections = snapshot
		? {
				drafts: snapshot.drafts !== undefined,
				tasks: snapshot.tasks !== undefined,
				docs: snapshot.docs !== undefined,
				decisions: snapshot.decisions !== undefined,
				milestones: snapshot.milestones !== undefined,
			}
		: workspaceRecords
			? { drafts: false, tasks: false, docs: true, decisions: true, milestones: false }
			: fullSections;
	const canManageProjects = !snapshot && browserSession.manage;
	const access = {
		snapshot,
		canManageProjects,
		canBrowseProjects: snapshot ? snapshot.capabilities?.browseProjects !== false : canManageProjects,
		canWrite: !snapshot,
		workspaceRecords,
		sections,
		projectId,
		apiClient: client,
	};
	return <BrowserAccessContext.Provider value={access}>{children}</BrowserAccessContext.Provider>;
}

export function useBrowserAccess() {
	const access = useContext(BrowserAccessContext);
	const { tasks, docs, decisions } = access.sections;
	return { ...access, canSearch: tasks || docs || decisions };
}
