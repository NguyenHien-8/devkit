import type { ServerWebSocket } from "bun";
import { draftsRoutes } from "../../features/drafts/api/routes.ts";
import { milestonesRoutes } from "../../features/milestones/api/routes.ts";
import { openInEditor, projectFileErrorResponse } from "../../features/records/api/record-responses.ts";
import { BrowserRecords } from "../../features/records/api/record-routes.ts";
import { searchRoutes } from "../../features/search/api/routes.ts";
import type { SearchResult } from "../../features/search/types/search.ts";
import { settingsRoutes } from "../../features/settings/api/routes.ts";
import { getTaskPrefixError } from "../../features/settings/domain/prefix-config.ts";
import { statisticsRoutes } from "../../features/statistics/api/routes.ts";
import { taskRoutes } from "../../features/tasks/api/routes.ts";
import { taskRow } from "../../features/tasks/api/task-rows.ts";
import { createReadinessGraph } from "../../features/tasks/domain/readiness.ts";
import { taskCorpusFromSnapshot, toTaskListItem } from "../../features/tasks/domain/task-detail.ts";
import type { Task } from "../../features/tasks/types/tasks.ts";
import { readWorkspaceProjectCounts, readWorkspaceProjectData } from "../../features/workspaces/services/workspace.ts";
import { WorkspaceWatch } from "../../features/workspaces/services/workspace-watch.ts";
import { projectPageBase } from "../../features/workspaces/web/lib/workspace.ts";
import type { ContentStore } from "../../infrastructure/cache/content-store.ts";
import { backgroundRefresh } from "../../infrastructure/git/refresh.ts";
import { resolveDevKitDirectory } from "../../infrastructure/storage/devkit-directory.ts";
import { ProjectFileError } from "../../infrastructure/storage/operations.ts";
import type { BrowserLoadingState } from "../../shared/browser-loading-state.ts";
import { Core } from "../devkit.ts";
import { defaultProjectName, initializeProject } from "../init.ts";
import { upgradeV1Project } from "../upgrade-v1.ts";

/** HTTP spellings only. Core parses the values and checks the project configuration. */
function parseOptionalBoolean(value: unknown): boolean | undefined {
	if (typeof value === "boolean") {
		return value;
	}
	if (typeof value === "string") {
		const normalized = value.trim().toLowerCase();
		if (normalized === "true") return true;
		if (normalized === "false") return false;
	}
	return undefined;
}

export interface ProjectSocketData {
	project: BrowserProject;
	overview: boolean;
}

/** Owns one checkout's requests, services and live updates for the life of the browser server. */
export class BrowserProject {
	readonly core: Core;
	readonly basePath: string;
	private readonly projectSockets = new Set<ServerWebSocket<ProjectSocketData>>();
	private readonly overviewSockets = new Set<ServerWebSocket<ProjectSocketData>>();
	private stopOverviewWatcher?: () => void;
	private contentStore: ContentStore | null = null;
	private servicesReadyPromise: Promise<void> | null = null;
	private servicesInitialized = false;
	private browserLoadingState: BrowserLoadingState = { type: "loading", message: null };
	private unsubscribeContentStore?: () => void;
	private readonly boardRows = new WeakMap<Task, ReturnType<typeof taskRow>>();
	private boardTasks?: SearchResult[];
	private boardRecords?: Promise<SearchResult[]>;
	private taskBroadcastTimer?: ReturnType<typeof setTimeout>;
	private pendingDataBroadcastScope: "tasks" | "milestones" = "tasks";
	private storeReadyBroadcasted = false;

	constructor(
		projectPath: string,
		readonly id?: string,
		private readonly overviewWatch = new WorkspaceWatch(),
		workspaceRoot?: string,
		mountedProject?: (id: string) => Core | undefined,
	) {
		this.core = new Core(projectPath, { enableWatchers: !id, workspaceRoot, mountedProject });
		if (id) this.core.filesystem.pinDevKitDirectory();
		this.basePath = id ? projectPageBase(id) : "";
	}

	private async ensureServicesReady(): Promise<void> {
		if (!this.servicesReadyPromise) {
			this.publishBrowserLoadingState({ type: "loading", message: null });
			const readyPromise = this.initializeServices()
				.then(() => this.publishBrowserLoadingState({ type: "loaded" }))
				.catch((error) => {
					if (this.servicesReadyPromise === readyPromise) this.servicesReadyPromise = null;
					this.publishBrowserLoadingState({
						type: "error",
						message: error instanceof Error ? error.message : String(error),
					});
					throw error;
				});
			this.servicesReadyPromise = readyPromise;
		}
		await this.servicesReadyPromise;
	}

	private async initializeServices(): Promise<void> {
		const store = await this.core.openLiveSession((message) => {
			this.publishBrowserLoadingState({ type: "loading", message });
		});
		this.contentStore = store;

		if (!this.unsubscribeContentStore) {
			this.unsubscribeContentStore = store.subscribe((event) => {
				if (event.type !== "documents" && event.type !== "decisions") this.boardTasks = undefined;
				if (event.type !== "tasks") this.boardRecords = undefined;
				if (event.type === "config") {
					this.storeReadyBroadcasted = true;
					this.broadcastConfigUpdated();
					return;
				}

				if (event.type === "ready") {
					if (!this.storeReadyBroadcasted) {
						this.storeReadyBroadcasted = true;
						return;
					}
					this.broadcastDataUpdated();
					return;
				}

				// Broadcast for tasks/documents/decisions so clients refresh caches/search
				this.storeReadyBroadcasted = true;
				this.broadcastDataUpdated();
			});
		}

		this.servicesInitialized = true;
	}

	private async getContentStoreInstance(): Promise<ContentStore> {
		await this.ensureServicesReady();
		if (!this.contentStore) {
			throw new Error("Content store not initialized");
		}
		return this.contentStore;
	}

	private broadcastDataUpdated(scope: "tasks" | "milestones" = "tasks") {
		// Milestone changes widen the message so clients also refetch milestone
		// entities; the debounce keeps the widest scope seen in the window.
		if (scope === "milestones") this.pendingDataBroadcastScope = "milestones";
		if (this.taskBroadcastTimer) clearTimeout(this.taskBroadcastTimer);
		this.taskBroadcastTimer = setTimeout(() => {
			this.taskBroadcastTimer = undefined;
			const message = this.pendingDataBroadcastScope === "milestones" ? "milestones-updated" : "tasks-updated";
			this.pendingDataBroadcastScope = "tasks";
			this.broadcast(message);
		}, 75);
	}

	private broadcastConfigUpdated() {
		this.broadcast("config-updated");
	}

	private publishBrowserLoadingState(state: BrowserLoadingState) {
		this.browserLoadingState = state;
		this.broadcast(state);
	}

	private socketMessage(event: string | BrowserLoadingState): string {
		if (this.id) return JSON.stringify({ projectId: this.id, event });
		return typeof event === "string" ? event : JSON.stringify(event);
	}

	private broadcast(event: string | BrowserLoadingState, sockets = this.projectSockets) {
		const message = this.socketMessage(event);
		for (const ws of sockets) {
			try {
				ws.send(message);
			} catch {}
		}
	}

	connect(ws: ServerWebSocket<ProjectSocketData>): void {
		if (ws.data.overview) {
			this.overviewSockets.add(ws);
			try {
				this.stopOverviewWatcher ??= this.overviewWatch.watch(
					this.core,
					(change) => this.broadcast(change === "config" ? "config-updated" : "tasks-updated", this.overviewSockets),
					(error) => this.overviewWatchFailed(error),
				);
			} catch (error) {
				this.overviewWatchFailed(error);
				return;
			}
			ws.send(this.socketMessage({ type: "loaded" }));
			return;
		}
		this.projectSockets.add(ws);
		ws.send(this.socketMessage(this.browserLoadingState));
		if (this.browserLoadingState.type === "loading") void this.ensureServicesReady().catch(() => {});
	}

	disconnect(ws: ServerWebSocket<ProjectSocketData>): void {
		this.projectSockets.delete(ws);
		if (this.overviewSockets.delete(ws) && this.overviewSockets.size === 0) {
			this.stopOverviewWatcher?.();
			this.stopOverviewWatcher = undefined;
		}
	}

	private overviewWatchFailed(error: unknown): void {
		this.broadcast(
			{ type: "error", message: error instanceof Error ? error.message : String(error) },
			this.overviewSockets,
		);
		for (const ws of this.overviewSockets) {
			ws.close(1011, "Workspace Overview updates are unavailable");
			this.disconnect(ws);
		}
	}

	async open(): Promise<Response> {
		const upgraded = await upgradeV1Project(this.core.fs.rootDir);
		if (upgraded?.records) this.core.disposeContentStore();
		await this.core.ensureConfigLoaded();
		return new Response(null, { status: 204 });
	}

	async overview(req: Request): Promise<Response> {
		try {
			const query = new URL(req.url).searchParams;
			const overview = await backgroundRefresh.run(true, async () => {
				if (query.get("records") !== "true") {
					return readWorkspaceProjectCounts(this.core, query.get("draftCount") === "true");
				}
				const data = await readWorkspaceProjectData(this.core);
				return { ...data, tasks: data.tasks.map(taskRow), drafts: data.drafts.map(taskRow) };
			});
			return Response.json(overview);
		} catch (error) {
			return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
		}
	}

	/** A route that answers with several tasks or drafts sends each through `taskRow` (src/features/tasks/api/task-rows.ts). */
	routes() {
		const tasks = taskRoutes(
			this.core,
			() => this.servicesInitialized,
			() => this.ensureServicesReady(),
			() => this.broadcastDataUpdated(),
		);
		return {
			...settingsRoutes(this.core),
			...draftsRoutes(this.core, () => this.broadcastDataUpdated(), tasks.restore, tasks.deleteDraft),
			...milestonesRoutes(this.core, () => this.broadcastDataUpdated("milestones")),
			...searchRoutes(this.core, () => this.liveBoard()),
			...statisticsRoutes(
				this.core,
				this.id,
				() => this.servicesInitialized,
				() => this.getContentStoreInstance(),
			),
			...new BrowserRecords(
				() => this.core,
				() => this.broadcastDataUpdated(),
				this.basePath,
			).routes(),
			...tasks.routes,
			"/api/status": {
				GET: async () => await this.handleGetStatus(),
			},
			"/api/init": {
				POST: async (req: Request) => await this.handleInit(req),
			},
			// The file viewer reads through the Core for this project.
			"/api/project-file": {
				GET: async (req: Request) => await this.handleReadProjectFile(req),
			},
			"/api/project-file/open-in-editor": {
				POST: async (req: Request) => await this.handleOpenProjectFileInEditor(req),
			},
		};
	}

	closeSockets(): void {
		for (const ws of [...this.projectSockets, ...this.overviewSockets]) {
			try {
				ws.close();
			} catch {}
			this.disconnect(ws);
		}
	}

	async stop(): Promise<void> {
		// A socket can start Core indexing without an HTTP request keeping the server open.
		// Let it finish before releasing its services, including when initialization failed.
		await this.servicesReadyPromise?.catch(() => {});
		if (this.taskBroadcastTimer) clearTimeout(this.taskBroadcastTimer);
		this.taskBroadcastTimer = undefined;
		// Stop filesystem watcher first to reduce churn
		try {
			this.unsubscribeContentStore?.();
			this.unsubscribeContentStore = undefined;
		} catch {}

		this.core.disposeSearchService();
		this.core.disposeContentStore();
		this.contentStore = null;
		this.boardTasks = undefined;
		this.boardRecords = undefined;
		this.servicesReadyPromise = null;
		this.servicesInitialized = false;
		this.browserLoadingState = { type: "loading", message: null };
		this.storeReadyBroadcasted = false;
		this.pendingDataBroadcastScope = "tasks";
	}

	private async handleReadProjectFile(req: Request): Promise<Response> {
		const path = new URL(req.url).searchParams.get("path") ?? "";
		try {
			return Response.json(await this.core.readProjectFile(path));
		} catch (error) {
			if (error instanceof ProjectFileError) return projectFileErrorResponse(error);
			console.error("Error reading project file:", error);
			return Response.json({ error: `${path} could not be read.` }, { status: 500 });
		}
	}

	private async handleOpenProjectFileInEditor(req: Request): Promise<Response> {
		const body = await req.json().catch(() => null);
		return openInEditor(this.core, { kind: "project", path: typeof body?.path === "string" ? body.path : "" });
	}

	private async liveBoard(): Promise<Response> {
		const store = await this.getContentStoreInstance();
		if (!this.boardRecords) {
			const pending = this.core.searchRecords({ types: ["document", "decision"] });
			this.boardRecords = pending;
			void pending.catch(() => {
				if (this.boardRecords === pending) this.boardRecords = undefined;
			});
		}
		const records = await this.boardRecords;
		if (!this.boardTasks) {
			const snapshot = store.getTaskCorpusSnapshot();
			const graph = createReadinessGraph(taskCorpusFromSnapshot(snapshot));
			this.boardTasks = snapshot.tasks.map((task) => {
				// Unchanged records keep their Markdown summaries. A dependency can still change their readiness.
				let row = this.boardRows.get(task);
				if (!row) {
					row = taskRow(task);
					this.boardRows.set(task, row);
				}
				const { isReady, isBlocked, flow } = toTaskListItem(task, graph);
				return { type: "task", task: { ...row, isReady, isBlocked, flow }, score: null };
			});
		}
		return Response.json([...this.boardTasks, ...records]);
	}

	private async handleGetStatus(): Promise<Response> {
		try {
			const config = await this.core.filesystem.loadConfig({ useCache: false });
			const devkitResolution = this.core.filesystem.resolveDevKitDirectoryInfo();
			return Response.json({
				initialized: !!config,
				defaultProjectName: defaultProjectName(this.core.filesystem.rootDir, config),
				projectPath: this.core.filesystem.rootDir,
				devkitDirectory: devkitResolution.devkitDir,
				devkitDirectorySource: devkitResolution.source,
				configLocation: devkitResolution.configSource,
				rootConfigPath: devkitResolution.rootConfigPath,
			});
		} catch (error) {
			return Response.json({ error: String(error) }, { status: 422 });
		}
	}

	private async handleInit(req: Request): Promise<Response> {
		try {
			const body = await req.json();
			const projectName = typeof body.projectName === "string" ? body.projectName.trim() : "";
			const { devkitDirectory: directory, devkitDirectorySource: source } = body;
			const devkitDirectory = typeof directory === "string" ? directory.trim() : undefined;
			const devkitDirectorySource =
				source === "devkit" || source === ".devkit" || source === "custom" ? source : undefined;
			const configLocation =
				body.configLocation === "folder" || body.configLocation === "root" ? body.configLocation : undefined;
			const filesystemOnly = parseOptionalBoolean(body.filesystemOnly) ?? false;
			const advancedConfig = { ...(body.advancedConfig || {}) };
			// The browser cannot choose a command for this server to run, as in Settings: Open in editor runs
			// defaultEditor, so it is set with `devkit config` only.
			delete advancedConfig.defaultEditor;

			// Input validation (browser layer responsibility)
			if (!projectName) {
				return Response.json({ error: "Project name is required" }, { status: 400 });
			}
			const taskPrefixError = getTaskPrefixError(
				typeof advancedConfig.taskPrefix === "string" ? advancedConfig.taskPrefix : "",
			);
			if (taskPrefixError) {
				return Response.json({ error: taskPrefixError }, { status: 400 });
			}

			// Check if already initialized (for browser, we don't allow re-init)
			// A root config may have appeared since this Core selected its default folder.
			const current = resolveDevKitDirectory(this.core.filesystem.rootDir);
			if (current.rootConfigExists || current.configPath) {
				return Response.json({ error: "Project is already initialized" }, { status: 400 });
			}

			// Call shared core init function
			const result = await initializeProject(this.core, {
				projectName,
				devkitDirectory,
				devkitDirectorySource,
				configLocation,
				filesystemOnly,
				advancedConfig,
				existingConfig: null,
			});

			// Ensure config watcher is set up now that config file exists
			if (this.contentStore) {
				await this.contentStore.ensureConfigWatcher();
			}

			return Response.json({
				success: result.success,
				projectName: result.projectName,
			});
		} catch (error) {
			console.error("Error initializing project:", error);
			const message = error instanceof Error ? error.message : "Failed to initialize project";
			return Response.json({ error: message }, { status: 500 });
		}
	}
}
