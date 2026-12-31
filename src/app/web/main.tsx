import { StrictMode, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { type BrowserSnapshot, browserSnapshot } from "../../features/export/web/lib/browser-snapshot";
import { watchPublication } from "../../features/export/web/lib/publication";
import { readTaskRouteState } from "../../features/tasks/web/lib/task-links";
import WorkspacePage from "../../features/workspaces/web/components/WorkspacePage";
import { PublishedWorkspace, WorkspaceProvider } from "../../features/workspaces/web/contexts/WorkspaceContext";
import {
	fetchBrowserWorkspace,
	projectIdFromPath,
	projectPageBase,
	workspaceRouterOf,
} from "../../features/workspaces/web/lib/workspace";
import type { WorkspaceProject } from "../../infrastructure/storage/workspace";
import { ApiClient } from "../../shared/web/lib/api";
import { browserSession } from "../../shared/web/lib/browser-session";
import { browserView, openBrowserView, workspaceScope } from "../../shared/web/lib/view-preferences";
import App from "./App";

interface WorkspaceRouteSelection {
	overview: boolean;
	workspaceRecords: boolean;
	scopeId?: string;
	selectedId?: string;
}

/** A parent project has the workspace pages of its scope. Its other addresses are its own project pages. */
function resolveSuperprojectSubPath(path: string, projectId: string): WorkspaceRouteSelection | null {
	const base = projectPageBase(projectId);
	// The server also serves the parent's Overview at `${base}/`. The parent's own task page opens over its workspace pages.
	const router =
		path === `${base}/` || path.startsWith(`${base}/tasks/`) ? "overview" : workspaceRouterOf(path, projectId);
	if (!router) return null;
	return { overview: true, workspaceRecords: router === "records", scopeId: projectId };
}

function resolveWorkspaceRoute(
	path: string,
	projects: readonly WorkspaceProject[],
	historyState: unknown,
): WorkspaceRouteSelection {
	const rootRouter = workspaceRouterOf(path);
	if (rootRouter) return { overview: true, workspaceRecords: rootRouter === "records" };
	const selectedId = projectIdFromPath(path);
	if (!selectedId) {
		return { overview: true, workspaceRecords: false };
	}
	const entry = projects.find((item) => item.id === selectedId);
	if (entry?.isSuperproject) {
		const scoped = resolveSuperprojectSubPath(path, selectedId);
		if (scoped) return scoped;
	}
	if (readTaskRouteState(historyState).fromOverview) {
		return { overview: true, workspaceRecords: false };
	}
	return { overview: false, workspaceRecords: false, selectedId };
}

const root = createRoot(document.getElementById("root") as HTMLElement);
function watchProject(change: () => void) {
	window.addEventListener("hashchange", change);
	return () => window.removeEventListener("hashchange", change);
}

function Reviewer({ publication }: { publication: BrowserSnapshot }) {
	const id = useSyncExternalStore(watchProject, () => {
		try {
			return projectIdFromPath(location.hash.slice(1).split(/[?#]/)[0] ?? "");
		} catch {
			return "";
		}
	});
	if (id !== undefined && id !== "." && !publication.workspace?.projects.some((project) => project.id === id)) {
		return (
			<main role="alert" className="p-8">
				<a href="#/projects">Project unavailable · Projects</a>
			</main>
		);
	}
	browserView.scope = id ? projectPageBase(id) : "/";
	return (
		<PublishedWorkspace publication={publication} selectedId={id}>
			<App key={id} publishedProjectId={id} />
		</PublishedWorkspace>
	);
}

async function openPage() {
	if (browserSnapshot) {
		const { revision, workspace } = browserSnapshot;
		if (revision) {
			if (
				!/^[a-f0-9]{40}$/.test(revision) ||
				!workspace?.projects.every((project) => project.snapshot.revision === revision)
			)
				throw new Error("Inconsistent workspace revision");
			watchPublication(revision);
		}
		return <Reviewer publication={browserSnapshot} />;
	}
	const workspace = await fetchBrowserWorkspace();
	if (!browserSession.projects) openBrowserView(workspace);
	const path = window.location.pathname;
	const projectsPage =
		browserSession.manage &&
		(path === "/projects" ||
			(browserSession.projects && path === "/") ||
			new URLSearchParams(location.search).get("setup") === "1");
	if (workspace.mode === "workspace") {
		const route: WorkspaceRouteSelection = projectsPage
			? { overview: false, workspaceRecords: false }
			: resolveWorkspaceRoute(path, workspace.projects, window.history.state?.usr);
		browserView.scope = route.selectedId ? projectPageBase(route.selectedId) : workspaceScope(route.scopeId);
		if (route.selectedId) {
			await new ApiClient({ projectId: route.selectedId }).openProject();
		}
		return (
			<WorkspaceProvider
				projects={workspace.projects}
				selectedId={route.selectedId}
				scopeId={route.scopeId}
				hasArchitecture={workspace.hasArchitecture}
				rootName={workspace.rootName}
				showOverview={route.overview && !route.workspaceRecords}
			>
				{route.overview ? (
					<WorkspacePage workspaceRecords={route.workspaceRecords} scopeId={route.scopeId} />
				) : (
					<App projectsPage={projectsPage} hasArchitecture={workspace.hasArchitecture} />
				)}
			</WorkspaceProvider>
		);
	}
	return (
		<App projectsPage={browserSession.manage && browserSession.projects} hasArchitecture={workspace.hasArchitecture} />
	);
}
window.addEventListener("devkit-stale", () => {
	const vi = document.documentElement.lang === "vi";
	root.render(
		<main role="alert" className="p-8 text-ink bg-surface">
			{vi ? "Không gian làm việc đã thay đổi. " : "The workspace has changed. "}
			<a className="underline" href="/projects">
				{vi ? "Tải lại dự án" : "Reload Projects"}
			</a>
		</main>,
	);
});
void openPage().then(
	(page) => root.render(<StrictMode>{page}</StrictMode>),
	(error) =>
		root.render(
			<main className="p-8" role="alert">
				{error.message}
				{browserSession.manage && (
					<a className="ml-2 underline" href="/projects">
						Projects
					</a>
				)}
			</main>,
		),
);
