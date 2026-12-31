import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { APP_PAGES } from "../../../../app/web/lib/app-pages";
import { collectAvailableLabels } from "../../../../shared/label-filter";
import { PageHeader } from "../../../../shared/web/components/PageHeader";
import { Button } from "../../../../shared/web/components/ui";
import { useBrowserAccess } from "../../../../shared/web/contexts/BrowserAccessContext";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { ApiClient, type WorkspaceRecordIndex } from "../../../../shared/web/lib/api";
import { browserSession } from "../../../../shared/web/lib/browser-session";
import DecisionDetail from "../../../decisions/web/components/DecisionDetail";
import DecisionLog from "../../../decisions/web/components/DecisionLog";
import DocumentationDetail from "../../../documents/web/components/DocumentationDetail";
import DocumentationIndex from "../../../documents/web/components/DocumentationIndex";
import type { Task } from "../../../tasks/types/tasks.ts";
import { TaskIdIndexProvider } from "../../../tasks/web/contexts/TaskIdIndexContext";
import type { ReportDependencyCleanup } from "../../../tasks/web/hooks/useDependencyCleanupNotice";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { projectPageBase } from "../lib/workspace";

const NO_TASKS: Task[] = [];

/** The same readers and editors as a project, backed by workspace aggregation on index views and own routes on detail views. */
export default function WorkspaceRecords({ onDependencyCleanup }: { onDependencyCleanup: ReportDependencyCleanup }) {
	const { apiClient, projectId } = useBrowserAccess();
	const { t } = useI18n();
	const { pathname, search } = useLocation();
	const showingArchived = new URLSearchParams(search).get("archived") === "true";
	// These records belong to a parent project or to the workspace root ("."). The root has tasks only when it is a
	// DevKit project itself, and only then is it among the workspace's projects.
	const owner = projectId ?? ".";
	const ownerHasTasks = useWorkspace()?.projectsWithRoot.some((project) => project.id === owner) ?? false;
	const [index, setIndex] = useState<WorkspaceRecordIndex>();
	const [archivedIndex, setArchivedIndex] = useState<WorkspaceRecordIndex>();
	const [ownerTasks, setOwnerTasks] = useState(NO_TASKS);
	const [revision, setRevision] = useState(0);
	const [error, setError] = useState<Error>();
	const latestRead = useRef(0);
	const refresh = useCallback(async () => {
		const read = ++latestRead.current;
		try {
			const [records, archivedRecords, ownerOverview] = await Promise.all([
				apiClient.fetchWorkspaceRecordIndex({ scope: "all" }),
				showingArchived
					? apiClient.fetchWorkspaceRecordIndex({ scope: "all", archived: true })
					: Promise.resolve(undefined),
				// The owner's tasks link its task IDs. The Overview's read creates no devkit folders; /api/tasks would.
				ownerHasTasks ? new ApiClient({ projectId: owner }).fetchProjectOverview() : Promise.resolve(undefined),
			]);
			if (latestRead.current !== read) return;
			setIndex(records);
			if (archivedRecords) setArchivedIndex(archivedRecords);
			setOwnerTasks(ownerOverview?.tasks ?? NO_TASKS);
			setRevision((version) => version + 1);
			setError(undefined);
		} catch (cause) {
			if (latestRead.current === read) setError(cause instanceof Error ? cause : new Error(String(cause)));
		}
	}, [apiClient, showingArchived, owner, ownerHasTasks]);
	useEffect(() => {
		void refresh();
		const eventsPath = projectId ? `${projectPageBase(projectId)}/api/record-events` : "/workspace/api/record-events";
		const changes = new EventSource(browserSession.id ? `${eventsPath}?session=${browserSession.id}` : eventsPath);
		changes.onopen = refresh;
		changes.onmessage = refresh;
		return () => {
			latestRead.current++;
			changes.close();
		};
	}, [projectId, refresh]);

	// The record index is relative to the queried workspace, including a nested superproject.
	const ownDocs = useMemo(
		() => (index?.docs ?? []).filter((doc) => !doc.projectScope || doc.projectScope.id === "."),
		[index?.docs],
	);
	const ownDecisions = useMemo(
		() => (index?.decisions ?? []).filter((decision) => !decision.projectScope || decision.projectScope.id === "."),
		[index?.decisions],
	);
	// Until the records arrive, the header of the page they belong to names it: this router serves only Docs and Decisions.
	const waitingHeader = (
		<PageHeader title={t(pathname.startsWith(APP_PAGES.decisions.path) ? "nav.allDecisions" : "nav.allDocs")} />
	);
	if (error) {
		return (
			<>
				{waitingHeader}
				<div role="alert" className="panel-gutter py-6 text-sm">
					<p>{error.message}</p>
					<Button variant="secondary" className="mt-3" onClick={refresh}>
						{t("common.retry")}
					</Button>
				</div>
			</>
		);
	}
	if (!index) {
		return (
			<>
				{waitingHeader}
				<p role="status" className="panel-gutter py-6 text-sm">
					{t("overview.loadingWorkspaceRecords")}
				</p>
			</>
		);
	}
	return (
		<TaskIdIndexProvider tasks={ownerTasks} docs={ownDocs} decisions={ownDecisions}>
			<Routes>
				<Route
					path="documentation"
					element={
						<DocumentationIndex
							docs={index.docs}
							archivedDocs={showingArchived ? (archivedIndex?.docs ?? []) : undefined}
							isLoading={showingArchived && !archivedIndex}
							onRetry={refresh}
						/>
					}
				/>
				<Route
					path="documentation/:id/:title?"
					element={
						<DocumentationDetail
							refreshVersion={revision}
							onRefreshData={refresh}
							onDependencyCleanup={onDependencyCleanup}
							availableLabels={collectAvailableLabels(index.docs)}
						/>
					}
				/>
				<Route
					path="decisions"
					element={
						<DecisionLog
							decisions={index.decisions}
							archivedDecisions={showingArchived ? (archivedIndex?.decisions ?? []) : undefined}
							statuses={index.statuses}
						/>
					}
				/>
				<Route
					path="decisions/:id/:title?"
					element={
						<DecisionDetail
							decisions={ownDecisions}
							onRefreshData={refresh}
							onDependencyCleanup={onDependencyCleanup}
						/>
					}
				/>
			</Routes>
		</TaskIdIndexProvider>
	);
}
