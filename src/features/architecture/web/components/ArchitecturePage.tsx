import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "../../../../shared/web/components/ui/controls";
import { ArchitectureIcon } from "../../../../shared/web/components/ui/icons";
import { useAddressBarLocation } from "../../../../shared/web/contexts/AddressBarLocationContext";
import { useBrowserAccess } from "../../../../shared/web/contexts/BrowserAccessContext";
import { useI18n } from "../../../../shared/web/contexts/I18nContext";
import { useTheme } from "../../../../shared/web/contexts/ThemeContext";
import { fetchGromaStatus } from "../../../../shared/web/lib/api";
import { browserSession } from "../../../../shared/web/lib/browser-session";
import { browserSnapshot } from "../../../export/web/lib/browser-snapshot";
import { matchesPublishedMap } from "../../../export/web/lib/publication";
import { useCloseTaskRoute } from "../../../tasks/web/components/TaskLink";
import { overviewTaskProject, pageBeneath, readTaskRouteState, taskRouteOf } from "../../../tasks/web/lib/task-links";
import { subtreeProjectsOfScope } from "../../../workspaces/domain/subproject-tree";
import { useWorkspace } from "../../../workspaces/web/contexts/WorkspaceContext";
import { publishedBase } from "../../../workspaces/web/lib/workspace";
import { publishedArchitectureWork } from "../../services/architecture-snapshot";
import type { GromaProjectLink, GromaStatusResponse } from "../../types/groma";
import { gromaMapSelection } from "../lib/groma-links";

function gromaThemeId(theme: "light" | "dark"): string {
	return `devkit-${theme}`;
}

interface ArchitecturePageProps {
	projectId?: string;
}

interface GromaOpenTaskMessage {
	gromaScheme?: "light" | "dark";
	gromaOpenTask?: {
		taskId: string;
		projectKey?: string;
	};
	gromaCloseTask?: boolean;
}

function resolveWorkspaceTaskProjectId(
	workspace: NonNullable<ReturnType<typeof useWorkspace>>,
	links: GromaProjectLink[] | undefined,
	projectId: string | undefined,
	taskId: string,
	projectKey: string | undefined,
): string | undefined {
	if (projectKey === "root" || projectKey === ".") return projectId ?? ".";
	const scope = subtreeProjectsOfScope(workspace.projectsWithRoot, projectId);
	if (projectKey) {
		const link = links?.find((item) => item.gromaKey === projectKey);
		return scope.find((item) => item.id === link?.devkitId)?.id;
	}
	// A bare ID is only unambiguous once every project in the map has supplied its tasks.
	if (scope.some((item) => !item.allTasks)) return undefined;
	const owners = scope.filter((item) =>
		item.allTasks?.some((itemTask) => itemTask.id.toLowerCase() === taskId.toLowerCase()),
	);
	return owners.length === 1 ? owners[0]?.id : undefined;
}

function ArchitectureBadgeIcon() {
	return (
		<div className="mb-4 flex size-10 items-center justify-center rounded-control border border-line bg-surface-2 text-accent-text">
			<ArchitectureIcon className="size-5" />
		</div>
	);
}

function UninitializedGromaCard({ onStartSetup }: { onStartSetup: () => void }) {
	const { t } = useI18n();
	return (
		<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 items-center justify-center bg-surface p-6">
			<div className="w-full max-w-lg rounded-panel border border-line bg-surface p-6">
				<ArchitectureBadgeIcon />
				<h1 className="text-base font-semibold text-ink">{t("architecture.setupTitle")}</h1>
				<p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{t("architecture.setupBody")}</p>
				<div className="mt-5">
					<button type="button" onClick={onStartSetup} className={PRIMARY_BUTTON}>
						{t("architecture.setupAction")}
					</button>
				</div>
			</div>
		</div>
	);
}

/** Groma owns the responsive details column. Its same-origin iframe can sit below a workspace breadcrumb. */
function useGromaTaskDock(iframeRef: RefObject<HTMLIFrameElement | null>, dock: HTMLElement | null, open: boolean) {
	useLayoutEffect(() => {
		const iframe = iframeRef.current;
		const main = iframe?.closest("main");
		if (!iframe || !dock || !main) return;
		const position = () => {
			const page = main.getBoundingClientRect();
			const frame = iframe.getBoundingClientRect();
			const panel = dock.getBoundingClientRect();
			const top = frame.top + panel.top - page.top;
			const right = page.right - frame.left - panel.right;
			const bottom = page.bottom - frame.top - panel.bottom;
			main.style.setProperty("--groma-task-inset", `${top}px ${right}px ${bottom}px auto`);
			main.style.setProperty("--groma-task-width", `${panel.width}px`);
		};
		position();
		main.setAttribute("data-groma-dock", "");
		const observer = new ResizeObserver(position);
		observer.observe(iframe);
		observer.observe(dock);
		return () => {
			observer.disconnect();
			main.removeAttribute("data-groma-dock");
			main.style.removeProperty("--groma-task-inset");
			main.style.removeProperty("--groma-task-width");
		};
	}, [iframeRef, dock]);

	useLayoutEffect(() => {
		dock?.toggleAttribute("data-devkit-task", open);
	}, [dock, open]);
}

export default function ArchitecturePage({ projectId }: ArchitecturePageProps) {
	const { theme, selectTheme } = useTheme();
	const { t } = useI18n();
	const { canSearch, snapshot } = useBrowserAccess();
	const workspace = useWorkspace();
	const location = useAddressBarLocation();
	const navigate = useNavigate();
	const mapEntry = useRef<string | null>(null);
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const [attempt, setAttempt] = useState(0);
	const [loadedFrame, setLoadedFrame] = useState<{ src: string; dock: HTMLElement | null }>();
	const initialThemeRef = useRef(theme);

	const openTask = taskRouteOf(location);
	const overviewProject = workspace && !workspace.selectedId ? overviewTaskProject(location) : undefined;
	const closeTask = useCloseTaskRoute(overviewProject);
	const mapPage = openTask ? pageBeneath(location, overviewProject) : location;

	const [status, setStatus] = useState<GromaStatusResponse | null>(null);
	const [loadingStatus, setLoadingStatus] = useState(!snapshot);
	const [setupTheme, setSetupTheme] = useState<typeof theme>();

	const loadStatus = useCallback(async () => {
		setLoadingStatus(true);
		try {
			const next = await fetchGromaStatus(projectId);
			setStatus(next);
		} catch {
			// Keep previous status if available; allow fallback to iframe if status endpoint is unreachable.
		} finally {
			setLoadingStatus(false);
		}
	}, [projectId]);

	useEffect(() => {
		setSetupTheme(undefined);
		if (!snapshot) void loadStatus();
	}, [loadStatus, snapshot]);

	const handleStartSetup = () => {
		initialThemeRef.current = theme;
		setSetupTheme(theme);
	};

	const mountKey = status?.mountKey;
	const publication = browserSnapshot ?? snapshot;
	const projectLinks = useMemo(
		() =>
			status?.projectLinks ??
			publication?.workspace?.projects
				.filter((item) => item.snapshot.architectureMap)
				.map(({ id }) => ({ devkitId: id, gromaKey: id })),
		[status, publication],
	);
	const mapSelection = gromaMapSelection(
		mapPage.search,
		projectLinks,
		snapshot?.revision ? (projectId ?? ".") : undefined,
	);
	const loading = loadingStatus && status === null;
	const missingProject =
		attempt > 1 ||
		(!snapshot && workspace && projectId && projectId !== "." && !mountKey) ||
		mapSelection === undefined;
	const needsSetup = status && !status.architectureInitialized && setupTheme === undefined;
	const shouldShowIframe = !loading && !missingProject && !needsSetup;

	const iframeSrc = useMemo(() => {
		const path =
			snapshot?.architectureMap?.replace(/\/?$/, "/") ??
			(mountKey ? `${browserSession.map}/projects/${encodeURIComponent(mountKey)}/` : `${browserSession.map}/`);
		const params = new URLSearchParams({
			embed: "devkit",
			...(snapshot?.revision && { published: snapshot.revision }),
			...(attempt && { refresh: String(attempt) }),
			...(canSearch && { search: "devkit" }),
			[new URLSearchParams(mapSelection).has("theme") ? "hostTheme" : "theme"]: gromaThemeId(
				setupTheme ?? initialThemeRef.current,
			),
		});
		return `${path}?${params}${mapSelection ? `&${mapSelection}` : ""}`;
	}, [snapshot, mountKey, setupTheme, mapSelection, canSearch, attempt]);

	// Safari paints the iframe white before its styles arrive. Keep the themed panel visible and the map sized.
	const frameReady = loadedFrame?.src === iframeSrc;
	useGromaTaskDock(iframeRef, frameReady ? loadedFrame.dock : null, openTask?.presentation === "panel");

	const syncIframeTheme = useCallback(() => {
		iframeRef.current?.contentWindow?.postMessage({ gromaTheme: gromaThemeId(theme) }, window.location.origin);
	}, [theme]);

	useEffect(() => {
		initialThemeRef.current = theme;
		if (shouldShowIframe) syncIframeTheme();
	}, [shouldShowIframe, syncIframeTheme, theme]);

	useEffect(() => {
		if (openTask) return;
		// The frame already has the initial view, even when a shared link starts with a task open.
		// Back returns to the same entry. An explicit element or flow link creates a new one even for the same URL.
		const newEntry = mapEntry.current !== null && location.key !== mapEntry.current;
		mapEntry.current = location.key;
		const message = mapSelection && newEntry ? { gromaView: `?${mapSelection}` } : { gromaClearTask: true };
		iframeRef.current?.contentWindow?.postMessage(message, window.location.origin);
	}, [openTask, mapSelection, location.key]);

	useEffect(() => {
		const handleMessage = (event: MessageEvent<GromaOpenTaskMessage>) => {
			if (
				event.origin !== window.location.origin ||
				event.source !== iframeRef.current?.contentWindow ||
				!event.data ||
				typeof event.data !== "object"
			)
				return;

			if (event.data.gromaScheme === "light" || event.data.gromaScheme === "dark") {
				selectTheme(event.data.gromaScheme);
				return;
			}

			if (event.data.gromaOpenTask) {
				if (snapshot?.revision && !frameReady) return;
				const { taskId, projectKey } = event.data.gromaOpenTask;
				if (!taskId) return;
				if (snapshot && projectKey) {
					const owner =
						projectKey === "root" ? "." : projectLinks?.find((item) => item.gromaKey === projectKey)?.devkitId;
					if (!owner) return;
					if (owner !== (projectId ?? ".")) {
						window.location.hash = publishedBase(owner) + "/architecture?task=" + encodeURIComponent(taskId);
						return;
					}
				}
				const params = new URLSearchParams(location.search);
				if (workspace && !workspace.selectedId) {
					const resolvedProject = resolveWorkspaceTaskProjectId(workspace, projectLinks, projectId, taskId, projectKey);
					if (resolvedProject) params.set("project", resolvedProject);
					else params.delete("project");
				}
				params.set("task", taskId);
				const origin = { pathname: location.pathname, search: location.search };
				navigate(
					{ pathname: location.pathname, search: `?${params.toString()}` },
					{
						replace: Boolean(openTask),
						state: openTask ? readTaskRouteState(location.state) : { background: origin },
					},
				);
				return;
			}

			if (event.data.gromaCloseTask && openTask) closeTask();
		};

		window.addEventListener("message", handleMessage);
		return () => window.removeEventListener("message", handleMessage);
	}, [location, navigate, openTask, closeTask, projectId, projectLinks, workspace, selectTheme, frameReady, snapshot]);

	if (loading) {
		return (
			<div className="flex h-full min-h-[calc(100dvh-3rem)] w-full flex-1 items-center justify-center bg-surface text-xs text-ink-3">
				{t("architecture.loadingStatus")}
			</div>
		);
	}

	if (missingProject) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-3 bg-surface text-sm text-ink">
				<p role="alert">{t("architecture.projectUnavailable")}</p>
				<button
					type="button"
					onClick={() => (snapshot ? setAttempt(0) : void loadStatus())}
					disabled={loadingStatus}
					className={SECONDARY_BUTTON}
				>
					{t("architecture.checkAgain")}
				</button>
			</div>
		);
	}

	if (needsSetup) {
		return <UninitializedGromaCard onStartSetup={handleStartSetup} />;
	}

	return (
		<iframe
			ref={iframeRef}
			data-groma-map
			title={t("nav.architectureMap")}
			src={iframeSrc}
			style={{ visibility: frameReady ? "visible" : "hidden" }}
			onLoad={async ({ currentTarget }) => {
				if (snapshot?.revision) {
					const doc = currentTarget.contentDocument;
					const matches = await matchesPublishedMap(snapshot, doc?.getElementById("world")?.textContent);
					if (currentTarget !== iframeRef.current || doc !== currentTarget.contentDocument) return;
					if (!matches) {
						setLoadedFrame(undefined);
						setAttempt(attempt + 1);
						return;
					}
				}
				if (snapshot?.architectureMap && snapshot.tasks && publication) {
					const devkitPublishedWork = publishedArchitectureWork(publication);
					currentTarget.contentWindow?.postMessage({ devkitPublishedWork }, window.location.origin);
				}
				const dock = currentTarget.contentDocument?.getElementById("details-dock") ?? null;
				setLoadedFrame({ src: iframeSrc, dock });
				// A shared map theme wins on entry. A sidebar change during loading still reaches the frame.
				if (new URL(currentTarget.src).searchParams.get("hostTheme") !== gromaThemeId(theme)) syncIframeTheme();
			}}
			className="architecture-map block h-full w-full border-0"
		/>
	);
}
