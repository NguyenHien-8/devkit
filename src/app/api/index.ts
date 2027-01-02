import { lookup } from "node:dns/promises";
import { existsSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import type { Server, ServerWebSocket } from "bun";
import pc from "picocolors";
import { directory, directoryIdentity, externalWorkspace, inside } from "../../../shared/external-storage.ts";
import {
	type ArchitectureBrowserOptions,
	GROMA_PLUGIN_PREFIX,
	GromaPluginHost,
	hasGromaArchitecture,
} from "../../features/architecture/api/groma-plugin.ts";
import { qualityQuery } from "../../features/code-quality/services/dashboard.ts";
import {
	type ArchivedMilestoneRow,
	listArchivedMilestones,
	listMilestones,
	type MilestoneRow,
} from "../../features/milestones/services/milestone-progress.ts";
import { workspaceRecordEvents } from "../../features/records/api/record-events.ts";
import { BrowserRecords } from "../../features/records/api/record-routes.ts";
import { parseStatisticsWindowParam } from "../../features/statistics/domain/statistics.ts";
import { loadWorkspaceStatistics } from "../../features/statistics/services/statistics-loader.ts";
import { discoverRepositories } from "../../features/workspaces/services/external.ts";
import {
	authorizedProjects,
	configureWorkspace,
	managementOptions,
	type SetupAccess,
} from "../../features/workspaces/services/setup.ts";
import {
	collectSuperprojectDecisions,
	collectSuperprojectDocuments,
} from "../../features/workspaces/services/superproject-queries.ts";
import { requireWorkspaceProject } from "../../features/workspaces/services/workspace.ts";
import {
	demoteWorkspaceDecision,
	demoteWorkspaceDocument,
	openWorkspaceRecords,
	promoteWorkspaceDecision,
	promoteWorkspaceDocument,
} from "../../features/workspaces/services/workspace-records.ts";
import { WorkspaceWatch } from "../../features/workspaces/services/workspace-watch.ts";
import {
	type BrowserWorkspace,
	projectIdFromPath,
	projectPagePaths,
	workspacePageAddresses,
} from "../../features/workspaces/web/lib/workspace.ts";
import { backgroundRefresh } from "../../infrastructure/git/refresh.ts";
import { resolveDevKitDirectory } from "../../infrastructure/storage/devkit-directory.ts";
import { isTaskLockError } from "../../infrastructure/storage/record-locks.ts";
import { pinOwner } from "../../infrastructure/storage/scope-registry.ts";
import {
	readWorkspaceProjects,
	resolveSuperprojectRoot,
	type WorkspaceProject,
} from "../../infrastructure/storage/workspace.ts";
import { launchBrowser } from "../../infrastructure/system/browser-launch.ts";
import { lastOpenedRoot, rememberOpenedRoot } from "../../infrastructure/system/preferences.ts";
import { getVersion } from "../../infrastructure/system/version.ts";
import {
	browserUrl,
	DEFAULT_BROWSER_HOSTNAME,
	isLoopbackBrowserHostname,
	normalizeBrowserHostname,
	REMOTE_ACCESS_WARNING,
} from "../../shared/browser-host.ts";
import { isAmbiguousIdError } from "../../shared/entity-id.ts";
import { RecordRefusedError } from "../devkit.ts";
import { runUiStartup } from "../tui/startup.ts";
import indexHtml from "../web/index.html";
import { BrowserProject, type ProjectSocketData } from "./project.ts";

const NO_STORE_HEADERS = {
	"Cache-Control": "no-store, max-age=0, must-revalidate",
	Pragma: "no-cache",
	Expires: "0",
} as const;

function applyNoStoreHeaders(headers: Headers): void {
	for (const [name, value] of Object.entries(NO_STORE_HEADERS)) {
		headers.set(name, value);
	}
}

export function markHtmlBundleNoStore(bundle: Bun.HTMLBundle): Bun.HTMLBundle {
	if (!bundle.files) {
		return bundle;
	}

	for (const file of bundle.files) {
		if (file.loader === "html" && file.isEntry) {
			Object.assign(file.headers, NO_STORE_HEADERS);
		}
	}

	return bundle;
}

const spaIndexHtml = markHtmlBundleNoStore(indexHtml);
const BUNDLE_ASSET_DIR_ENV = "DEVKIT_BUNDLE_ASSET_DIR";

type BrowserHost = { hostname: string; address: string };

export async function resolveBrowserHost(value = DEFAULT_BROWSER_HOSTNAME): Promise<BrowserHost> {
	const hostname = normalizeBrowserHostname(value);
	const address = net.isIP(hostname) ? hostname : (await lookup(hostname)).address;
	return { hostname, address };
}

const MIN_PORT = 1;
const MAX_PORT = 65535;

export async function isPortAvailable(port: number, hostname = DEFAULT_BROWSER_HOSTNAME): Promise<boolean> {
	if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) return false;
	return new Promise((resolve, reject) => {
		const srv = net.createServer();
		srv.listen(port, hostname, () => srv.close(() => resolve(true)));
		srv.on("error", (error: NodeJS.ErrnoException) => {
			// Windows can report EACCES when another process holds the port exclusively.
			if (error.code === "EADDRINUSE" || (process.platform === "win32" && error.code === "EACCES")) {
				resolve(false);
			} else {
				reject(error);
			}
		});
	});
}

export async function findNextAvailablePort(
	startPort: number,
	maxPort = MAX_PORT,
	hostname = DEFAULT_BROWSER_HOSTNAME,
): Promise<number | null> {
	if (!Number.isInteger(startPort) || !Number.isInteger(maxPort)) return null;

	const firstPort = Math.max(startPort, MIN_PORT);
	const lastPort = Math.min(maxPort, MAX_PORT);
	for (let port = firstPort; port <= lastPort; port++) {
		if (await isPortAvailable(port, hostname)) {
			return port;
		}
	}
	return null;
}

type RouteHandler = (req: Request & { params: { id: string } }) => Response | Promise<Response>;
type Routes = Record<string, Bun.HTMLBundle | Record<string, RouteHandler>>;

function directoryConflict(project: BrowserProject): Response | undefined {
	try {
		project.core.fs.assertDevKitDirectoryBinding();
	} catch (error) {
		return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 409 });
	}
}

async function buildWorkspaceRecordIndexResponse(targetRoot: string, req: Request): Promise<Response> {
	const url = new URL(req.url);
	const archived = url.searchParams.get("archived") === "true";
	const scope = url.searchParams.get("scope");
	const core = await openWorkspaceRecords(targetRoot);
	const statuses = await core.getDecisionStatuses();

	if (scope === "all") {
		const [scopedDocs, scopedDecisions] = await Promise.all([
			collectSuperprojectDocuments({ root: targetRoot }, { archived }),
			collectSuperprojectDecisions({ root: targetRoot }, { archived }),
		]);
		return Response.json({
			docs: scopedDocs.map((entry) => ({
				...entry.document,
				projectScope: { id: entry.subproject, treePath: entry.treePath, projectName: entry.projectName },
			})),
			decisions: scopedDecisions.map((entry) => ({
				...entry.decision,
				projectScope: { id: entry.subproject, treePath: entry.treePath, projectName: entry.projectName },
			})),
			statuses,
		});
	}

	const [docs, decisions] = await Promise.all([
		archived ? core.listArchivedDocuments() : core.listDocuments(),
		archived ? core.listArchivedDecisions() : core.listDecisions(),
	]);
	return Response.json({ docs, decisions, statuses });
}

function workspaceMoveErrorStatus(error: unknown): number {
	return error instanceof RecordRefusedError || isAmbiguousIdError(error) || isTaskLockError(error) ? 409 : 500;
}

async function readOptionalProjectId(req: Request): Promise<string | undefined> {
	const text = await req.text().catch(() => "");
	if (!text.trim()) return undefined;
	const parsed = JSON.parse(text) as { projectId?: unknown };
	return typeof parsed?.projectId === "string" && parsed.projectId.trim() ? parsed.projectId.trim() : undefined;
}

/** Addresses the browser app reads data from, as opposed to the pages a person opens. */
function isApiAddress(path: string): boolean {
	return path.startsWith("/api/") || path.startsWith("/workspace/api/");
}

async function readProjectName(project: BrowserProject): Promise<string> {
	project.core.fs.assertDevKitDirectoryBinding();
	const config = await project.core.fs.loadConfig({ useCache: false });
	if (!config) throw new Error(`No DevKit project configuration at ${project.core.fs.rootDir}.`);
	return config.projectName;
}

export class DevKitServer {
	standaloneProject?: BrowserProject;
	private configuring = false;
	private activeWrites = 0;
	private readonly access: SetupAccess;
	private session = crypto.randomUUID();
	private managed = false;
	private readonly bindings = new WeakMap<BrowserProject, () => boolean>();

	private workspace?: { root: string; file: string; projects: WorkspaceProject[] };
	private gromaPlugin: GromaPluginHost;
	private readonly overviewWatch = new WorkspaceWatch();
	private projects = new Map<string, BrowserProject>();
	private readonly mountedProject = (id: string) => this.projects.get(id)?.core;
	private server: Server<ProjectSocketData> | null = null;
	private loopbackOnly = true;
	private runtimeWorkingDirectory: string | null = null;
	private stopping?: Promise<void>;
	private workspaceRefresh?: Promise<void>;
	private rebuildRoutes?: () => void;
	private recordConnections = new AbortController();

	private readonly architectureProjects = () => {
		const projects = this.standaloneProject ? [this.standaloneProject] : [...this.projects.values()];
		return projects.filter((project) => this.current(project));
	};

	private binding(path: string) {
		const owner = pinOwner(path, externalWorkspace(path));
		if (owner) {
			owner.check();
			return () => {
				owner.check();
				return true;
			};
		}
		const id = directoryIdentity(path);
		return () => directoryIdentity(path) === id && !pinOwner(path, externalWorkspace(path));
	}
	private current(project: BrowserProject | undefined) {
		if (!project) return false;
		try {
			return this.bindings.get(project)?.() ?? false;
		} catch {
			return false;
		}
	}
	private rotateSession() {
		this.session = crypto.randomUUID();
		this.gromaPlugin.basePath = GROMA_PLUGIN_PREFIX + "/session-" + this.session;
		this.recordConnections.abort();
		this.recordConnections = new AbortController();
	}
	private stale() {
		return Response.json(
			{ error: "Workspace changed. Reload Projects." },
			{ status: 409, headers: { "X-DevKit-Stale": "1" } },
		);
	}
	private sessionHeaders() {
		const headers = new Headers({
			"X-DevKit-Session": this.session,
			"X-DevKit-Map": this.gromaPlugin.basePath,
			"Cache-Control": "no-store",
		});
		const root = this.workspace?.root ?? this.standaloneProject?.core.fs.rootDir;
		if (root) headers.set("X-DevKit-View", Bun.hash(root).toString(36));
		if (this.loopbackOnly) headers.set("X-DevKit-Manage", "1");
		if (this.setup) headers.set("X-DevKit-Projects", "1");
		return headers;
	}
	private staleSession(req: Request) {
		const token = req.headers.get("x-devkit-session") ?? new URL(req.url).searchParams.get("session");
		return !!token && token !== this.session;
	}

	constructor(
		project: string | { root?: string; file: string; projects: WorkspaceProject[] },
		private setup?: SetupAccess,
		private readonly architecture: ArchitectureBrowserOptions = {},
	) {
		if (typeof project === "string") {
			const rootDir = directory(resolve(project));
			this.access = setup ?? { sources: rootDir, storage: rootDir, launchRoot: rootDir };
			if (!setup) this.standaloneProject = new BrowserProject(rootDir);
			this.gromaPlugin = new GromaPluginHost(rootDir, this.architectureProjects, undefined, architecture);
		} else {
			const rootDir = directory(project.root ? resolve(project.root) : resolveSuperprojectRoot(project.file));
			this.access = { sources: rootDir, storage: rootDir, launchRoot: rootDir };
			this.workspace = {
				root: rootDir,
				file: project.file,
				projects: project.projects.map((entry) => ({ ...entry })),
			};
			this.gromaPlugin = new GromaPluginHost(
				rootDir,
				this.architectureProjects,
				() => this.workspace?.projects,
				architecture,
			);
		}
	}

	getPort(): number | null {
		return this.server?.port ?? null;
	}

	private async loadWorkspaceProjects(entries: WorkspaceProject[]): Promise<Map<string, BrowserProject>> {
		const next = new Map<string, BrowserProject>();
		const root = this.projects.get(".");
		if (root) next.set(".", root);
		for (const entry of entries) {
			if (entry.error) continue;
			try {
				let project = this.projects.get(entry.id);
				if (project?.core.fs.rootDir !== entry.path || !this.current(project)) {
					project = new BrowserProject(
						entry.path,
						entry.id,
						this.overviewWatch,
						this.workspace?.root,
						this.mountedProject,
					);
				}
				this.bindings.set(project, this.binding(entry.path));
				await readProjectName(project);
				next.set(entry.id, project);
			} catch (error) {
				entry.error = error instanceof Error ? error.message : String(error);
			}
		}
		return next;
	}

	private async reconcileWorkspace(): Promise<void> {
		if (!this.workspace || !this.projects.has(".") || this.stopping) return;
		if (this.workspaceRefresh) return this.workspaceRefresh;
		const workspace = this.workspace;
		this.workspaceRefresh = (async () => {
			const entries = await authorizedProjects(this.access, workspace.root);
			if (
				JSON.stringify(entries) === JSON.stringify(workspace.projects) &&
				[...this.projects.values()].every((p) => this.current(p))
			)
				return;
			const next = await this.loadWorkspaceProjects(entries);
			if (this.stopping || this.workspace !== workspace) return;
			const retired = [...this.projects].filter(([id, project]) => next.get(id) !== project);
			if (retired.length || this.projects.size !== next.size) this.rotateSession();
			this.projects = next;
			workspace.projects = entries;
			await this.gromaPlugin.stop();
			this.rebuildRoutes?.();
			for (const [, project] of retired) {
				project.closeSockets();
				await project.stop();
			}
		})();
		try {
			await this.workspaceRefresh;
		} finally {
			this.workspaceRefresh = undefined;
		}
	}

	private async describeWorkspace(): Promise<BrowserWorkspace> {
		if (!this.workspace) {
			const rootDir = this.standaloneProject?.core.fs.rootDir;
			const hasArchitecture = rootDir ? hasGromaArchitecture(rootDir) : false;
			return hasArchitecture ? { mode: "single", hasArchitecture: true } : { mode: "single" };
		}
		await this.reconcileWorkspace();
		const projects = await Promise.all(
			this.workspace.projects.map(async (entry) => {
				// An open project with the key of an entry that cannot be read is another project.
				const project = entry.error ? undefined : this.projects.get(entry.id);
				if (!project) return entry;
				try {
					return { ...entry, projectName: await readProjectName(project) };
				} catch (error) {
					return { ...entry, error: error instanceof Error ? error.message : String(error) };
				}
			}),
		);
		const rootConfig = await this.projects
			.get(".")
			?.core.fs.loadConfig({ useCache: false })
			.catch(() => null);
		const rootName = rootConfig?.projectName || undefined;
		const hasArchitecture = hasGromaArchitecture(this.workspace.root, this.workspace.projects);
		return {
			mode: "workspace",
			...(rootName ? { rootName } : {}),
			...(hasArchitecture ? { hasArchitecture: true } : {}),
			projects,
		};
	}

	/**
	 * The rows of `devkit milestone list`, or with `archived` those of `milestone list --archived`, for the workspace or
	 * for the nested workspace `scope`, with the projects named as All tasks names them. The page asks for them after it
	 * has loaded every changed project (BrowserProject.overview), so the open projects have their current tasks and none
	 * of them is read again here.
	 */
	private async listWorkspaceMilestones(
		workspaceRoot: string,
		{ scope, archived, projects }: { scope?: string; archived: boolean; projects: boolean },
	): Promise<MilestoneRow[] | ArchivedMilestoneRow[] | string[]> {
		const root = scope
			? requireWorkspaceProject(await readWorkspaceProjects(workspaceRoot), scope, workspaceRoot).path
			: workspaceRoot;
		// A folder can be a valid choice here even when a project at another level takes its name in the outer workspace.
		if (projects) {
			return (await readWorkspaceProjects(root)).filter((project) => !project.error).map((project) => project.path);
		}
		const listed = { workspace: { root, namedFrom: workspaceRoot }, ownRecordsOnly: false };
		if (archived) return await listArchivedMilestones(listed);
		const openProjects = new Map([...this.projects.values()].map(({ core }) => [core.fs.rootDir, core]));
		return await backgroundRefresh.run(true, () => listMilestones(listed, openProjects));
	}

	private async mount(root: string) {
		const file = resolveDevKitDirectory(root).configPath;
		const entries = file ? await authorizedProjects(this.access, root) : [];
		const workspace =
			file && (entries.length || externalWorkspace(root)) ? { root, file, projects: entries } : undefined;
		const primary = workspace
			? new BrowserProject(root, ".", this.overviewWatch, root, this.mountedProject)
			: new BrowserProject(root);
		this.bindings.set(primary, this.binding(root));
		await primary.core.fs.loadConfig();
		await this.workspaceRefresh;
		if (this.stopping) throw new Error("Server is stopping.");
		const old = this.standaloneProject ? [this.standaloneProject] : [...this.projects.values()];
		await this.gromaPlugin.stop();
		for (const project of old) {
			project.closeSockets();
			await project.stop();
		}
		this.workspace = workspace;
		this.standaloneProject = workspace ? undefined : primary;
		this.projects = new Map();
		if (workspace) {
			this.projects.set(".", primary);
			this.projects = await this.loadWorkspaceProjects(entries);
		}
		this.gromaPlugin = new GromaPluginHost(
			root,
			this.architectureProjects,
			() => this.workspace?.projects,
			this.architecture,
		);
		this.setup = undefined;
		this.rotateSession();
		this.rebuildRoutes?.();
	}

	private async projectChoices() {
		const data = await managementOptions(this.access, this.workspace?.root ?? this.standaloneProject?.core.fs.rootDir);
		if (data.name || data.problem) return data;
		const root = await lastOpenedRoot(data.sources, data.storage);
		if (!root) return data;
		const folder = data.workspaces.find((item) => resolve(data.storage, item) === root);
		if (!folder && !inside(data.sources, root)) return data;
		return { ...data, last: { root, folder } };
	}

	private async managementRequest(req: Request) {
		const path = new URL(req.url).pathname;
		if (!this.loopbackOnly || req.headers.get("x-devkit-setup") !== "1" || this.stopping)
			return new Response("Forbidden", { status: 403 });
		const writing = req.method === "POST";
		if (this.staleSession(req)) return this.stale();
		if (this.configuring || (writing && this.activeWrites))
			return Response.json({ error: "Another operation is in progress. Retry shortly." }, { status: 409 });
		if (writing) {
			if (req.headers.get("content-type") !== "application/json" || !req.headers.has("origin"))
				return new Response("Forbidden", { status: 403 });
			if (req.headers.get("x-devkit-session") !== this.session) return this.stale();
			this.configuring = true;
		}
		try {
			if (!writing) {
				const data = path.endsWith("/discover")
					? { repositories: await discoverRepositories(this.access.sources) }
					: await this.projectChoices();
				return Response.json(data, { headers: this.sessionHeaders() });
			}
			const input = await req.json();
			if (input.action) await this.reconcileWorkspace();
			if (this.staleSession(req)) return this.stale();
			if (input.action) {
				const root = this.workspace?.root;
				if (!root || !this.current(this.projects.get(".")) || resolve(this.access.storage, input.folder) !== root)
					return this.stale();
			}
			const root = await configureWorkspace(this.access, input);
			if (root === this.workspace?.root && input.action) await this.reconcileWorkspace();
			else await this.mount(root);
			this.managed = true;
			rememberOpenedRoot(root);
			return Response.json({ root });
		} catch (error) {
			return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
		} finally {
			if (writing) this.configuring = false;
		}
	}

	/** Keep writes on their original mount until the handler completes, including asynchronous record moves. */
	private async serveBoundRequest(
		req: Parameters<RouteHandler>[0],
		handler: RouteHandler,
		path: string,
		project?: BrowserProject,
	) {
		if (this.configuring) return Response.json({ error: "Workspace change in progress." }, { status: 409 });
		const writing = req.method !== "GET";
		if (writing && this.managed && req.headers.get("x-devkit-session") !== this.session) return this.stale();
		if (path.endsWith("/api/init")) {
			if (!this.loopbackOnly || !req.headers.has("origin") || project !== this.standaloneProject)
				return new Response("Forbidden", { status: 403 });
			if (this.activeWrites) return Response.json({ error: "Initialization already in progress." }, { status: 409 });
		}
		if (writing) this.activeWrites++;
		try {
			if (
				this.workspace &&
				(writing ||
					(project && req.headers.has("x-devkit-session")) ||
					(this.managed && path !== "/api/workspace" && path !== "/api/version"))
			) {
				try {
					await this.reconcileWorkspace();
				} catch (error) {
					return Response.json({ error: String(error) }, { status: 422 });
				}
			}
			if (this.staleSession(req)) return this.stale();
			if (this.workspace && this.projects.has(".") && !this.current(this.projects.get("."))) return this.stale();
			if (
				project &&
				(!this.current(project) || (project.id ? this.projects.get(project.id) : this.standaloneProject) !== project)
			)
				return this.stale();
			const result = await handler(req);
			if (!writing && project && !this.current(project)) return this.stale();
			return result;
		} finally {
			if (writing) this.activeWrites--;
		}
	}

	/** A route that answers with several tasks or drafts sends each through `taskRow` (src/features/tasks/api/task-rows.ts). */
	private routes(rejectUntrustedBrowserRequest: (req: Request) => Response | undefined): Routes {
		const routes: Routes = { "/": spaIndexHtml, "/projects": spaIndexHtml };
		// Bun serves these handlers without going through fetch. Only the static shell contains no project data.
		const addHandlers = (path: string, methods: Record<string, RouteHandler>, project?: BrowserProject) => {
			for (const [method, handler] of Object.entries(methods)) {
				methods[method] = async (req) => {
					const rejected = rejectUntrustedBrowserRequest(req) ?? (project && directoryConflict(project));
					if (rejected) return rejected;
					if (path.startsWith("/api/management")) return handler(req);
					return this.serveBoundRequest(req, handler, path, project);
				};
			}
			routes[path] = methods;
		};
		const manage = (req: Request) => this.managementRequest(req);
		addHandlers("/api/management", { GET: manage, POST: manage });
		addHandlers("/api/management/discover", { GET: manage });
		// The workspace pages of a scope, the workspace root or a parent project (WORKSPACE_PAGE_ROUTERS).
		const addWorkspacePages = (scopeId?: string) => {
			for (const { address, router } of workspacePageAddresses(scopeId)) {
				routes[address] = spaIndexHtml;
				if (router === "records") routes[`${address}/*`] = spaIndexHtml;
			}
		};

		addHandlers("/api/workspace", {
			GET: async (req) => {
				try {
					const workspace = await this.describeWorkspace();
					if (this.staleSession(req)) return this.stale();
					return Response.json(workspace, { headers: this.sessionHeaders() });
				} catch (error) {
					const headers = this.sessionHeaders();
					headers.set("X-DevKit-Projects", "1");
					return Response.json({ error: String(error) }, { status: 422, headers });
				}
			},
		});
		addHandlers("/api/version", { GET: async () => Response.json({ version: await getVersion() }) });
		addHandlers("/api/groma/status", {
			GET: async (req) => {
				const projectId = new URL(req.url).searchParams.get("project")?.trim() || undefined;
				return Response.json(await this.gromaPlugin.getStatus({ projectId }));
			},
		});
		const workspaceTarget = this.workspace?.root ?? this.workspace?.file;
		if (workspaceTarget) {
			addWorkspacePages();
			addHandlers("/workspace/api/statistics", {
				GET: async (req) => {
					try {
						const rawDays = new URL(req.url).searchParams.get("days");
						const windowDays = parseStatisticsWindowParam(rawDays);
						if (windowDays === "invalid") {
							return Response.json(
								{ error: 'Invalid days parameter. Provide a positive integer (1-3650) or "all".' },
								{ status: 400 },
							);
						}
						const scopeSelector = new URL(req.url).searchParams.get("scope")?.trim() || undefined;
						const statistics = await loadWorkspaceStatistics(workspaceTarget, { scopeSelector, windowDays });
						return Response.json(statistics);
					} catch (error) {
						console.error("Error getting workspace statistics:", error);
						return Response.json(
							{ error: error instanceof Error ? error.message : "Failed to get workspace statistics" },
							{ status: 500 },
						);
					}
				},
			});
			addHandlers("/workspace/api/milestones", {
				GET: async (req) => {
					try {
						const params = new URL(req.url).searchParams;
						const scope = params.get("scope")?.trim() || undefined;
						const archived = params.get("archived") === "true";
						const projects = params.get("projects") === "true";
						return Response.json(await this.listWorkspaceMilestones(workspaceTarget, { scope, archived, projects }));
					} catch (error) {
						console.error("Error getting workspace milestones:", error);
						return Response.json(
							{ error: error instanceof Error ? error.message : "Failed to get workspace milestones" },
							{ status: 500 },
						);
					}
				},
			});
			const getCore = async () => this.mountedProject(".") ?? openWorkspaceRecords(workspaceTarget);
			addHandlers("/workspace/api/record-events", {
				GET: (req) => {
					this.server?.timeout(req, 0);
					return workspaceRecordEvents(workspaceTarget, AbortSignal.any([req.signal, this.recordConnections.signal]));
				},
			});
			for (const [path, methods] of Object.entries(new BrowserRecords(getCore, undefined, "/workspace").routes()))
				addHandlers(`/workspace${path}`, methods);
			addHandlers("/workspace/api/record-index", {
				GET: async (req) => await buildWorkspaceRecordIndexResponse(workspaceTarget, req),
			});
			addHandlers("/workspace/api/docs/:id/demote", {
				POST: async (req) => {
					try {
						const projectId = await readOptionalProjectId(req);
						const projectPath = projectId && this.mountedProject(projectId)?.fs.rootDir;
						return Response.json(await demoteWorkspaceDocument(workspaceTarget, req.params.id, projectId, projectPath));
					} catch (error) {
						return Response.json(
							{ error: error instanceof Error ? error.message : String(error) },
							{ status: workspaceMoveErrorStatus(error) },
						);
					}
				},
			});
			addHandlers("/workspace/api/decisions/:id/demote", {
				POST: async (req) => {
					try {
						const projectId = await readOptionalProjectId(req);
						const projectPath = projectId && this.mountedProject(projectId)?.fs.rootDir;
						return Response.json(await demoteWorkspaceDecision(workspaceTarget, req.params.id, projectId, projectPath));
					} catch (error) {
						return Response.json(
							{ error: error instanceof Error ? error.message : String(error) },
							{ status: workspaceMoveErrorStatus(error) },
						);
					}
				},
			});
		}
		const entryById = new Map(this.workspace?.projects.map((entry) => [entry.id, entry]) ?? []);
		const projects = this.standaloneProject ? [this.standaloneProject] : this.projects.values();
		for (const project of projects) {
			const base = project.basePath;
			addHandlers(
				`${base}/api/quality`,
				{
					GET: async (req) => {
						try {
							const params = new URL(req.url).searchParams;
							if (params.size > 24 || new Set(params.keys()).size !== params.size) throw Error();
							const result = await qualityQuery(project.core, Object.fromEntries(params), req.signal);
							return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
						} catch {
							return Response.json(
								{ error: "Quality query unavailable. Check the repository, snapshot and quality configuration." },
								{ status: 400 },
							);
						}
					},
				},
				project,
			);
			addHandlers(`${base}/api/overview`, { GET: (req) => project.overview(req) }, project);
			if (base) {
				routes[base] = spaIndexHtml;
				routes[`${base}/`] = spaIndexHtml;
				addHandlers(`${base}/api/open`, { POST: () => project.open() }, project);
			}
			if (base && project.id && entryById.get(project.id)?.isSuperproject) {
				addWorkspacePages(project.id);
				const subTarget = project.core.fs.rootDir;
				addHandlers(
					`${base}/api/record-events`,
					{
						GET: (req) => {
							this.server?.timeout(req, 0);
							return workspaceRecordEvents(subTarget, AbortSignal.any([req.signal, this.recordConnections.signal]));
						},
					},
					project,
				);
				addHandlers(
					`${base}/api/record-index`,
					{
						GET: async (req) => await buildWorkspaceRecordIndexResponse(subTarget, req),
					},
					project,
				);
			}
			if (workspaceTarget && project.id && project.id !== ".") {
				const projectId = project.id;
				addHandlers(
					`${base}/api/decisions/:id/move-to-workspace`,
					{
						POST: async (req) => {
							try {
								return Response.json(
									await promoteWorkspaceDecision(workspaceTarget, projectId, req.params.id, project.core.fs.rootDir),
								);
							} catch (error) {
								return Response.json(
									{ error: error instanceof Error ? error.message : String(error) },
									{ status: workspaceMoveErrorStatus(error) },
								);
							}
						},
					},
					project,
				);
				addHandlers(
					`${base}/api/docs/:id/move-to-workspace`,
					{
						POST: async (req) => {
							try {
								return Response.json(
									await promoteWorkspaceDocument(workspaceTarget, projectId, req.params.id, project.core.fs.rootDir),
								);
							} catch (error) {
								return Response.json(
									{ error: error instanceof Error ? error.message : String(error) },
									{ status: workspaceMoveErrorStatus(error) },
								);
							}
						},
					},
					project,
				);
			}
			for (const path of projectPagePaths) routes[base + path] = spaIndexHtml;
			for (const [path, methods] of Object.entries(project.routes())) addHandlers(base + path, methods, project);
			if (workspaceTarget && base && project.id && entryById.get(project.id)?.isSuperproject) {
				const scopeId = project.id;
				addHandlers(
					`${base}/api/statistics`,
					{
						GET: async (req) => {
							try {
								const rawDays = new URL(req.url).searchParams.get("days");
								const windowDays = parseStatisticsWindowParam(rawDays);
								if (windowDays === "invalid") {
									return Response.json(
										{ error: 'Invalid days parameter. Provide a positive integer (1-3650) or "all".' },
										{ status: 400 },
									);
								}
								const statistics = await loadWorkspaceStatistics(workspaceTarget, {
									scopeSelector: scopeId,
									windowDays,
								});
								return Response.json(statistics);
							} catch (error) {
								console.error("Error getting scoped workspace statistics:", error);
								return Response.json(
									{ error: error instanceof Error ? error.message : "Failed to get statistics" },
									{ status: 500 },
								);
							}
						},
					},
					project,
				);
			}
		}
		return routes;
	}

	private async serveArchitecture(req: Request, pathname: string, server: Server<ProjectSocketData>) {
		if (this.workspace || this.managed || req.method !== "GET") {
			try {
				await this.reconcileWorkspace();
			} catch (error) {
				return Response.json({ error: String(error) }, { status: 422 });
			}
		}
		const primary = this.standaloneProject ?? this.projects.get(".");
		if (primary && !this.current(primary)) return this.stale();
		const prefix = this.gromaPlugin.basePath;
		if (this.configuring || this.setup || (pathname !== prefix && !pathname.startsWith(prefix + "/")))
			return this.stale();
		this.activeWrites++;
		try {
			return await this.gromaPlugin.handleRequest(req, (r) => server.timeout(r, 0));
		} finally {
			this.activeWrites--;
		}
	}

	async start(port?: number, openBrowser = true, resolvedHost?: BrowserHost): Promise<void> {
		// Prevent duplicate starts (e.g., accidental re-entry)
		if (this.server) {
			console.log("Server already running");
			return;
		}
		// Load the validated project configuration.
		const config = await this.standaloneProject?.core.fs.loadConfig();
		if (this.workspace) {
			const { root, projects } = this.workspace;
			if (resolveDevKitDirectory(root).configPath)
				this.projects.set(".", new BrowserProject(root, ".", this.overviewWatch, root, this.mountedProject));
			this.projects = await this.loadWorkspaceProjects(projects);
		}

		for (const project of this.standaloneProject ? [this.standaloneProject] : this.projects.values())
			this.bindings.set(project, this.binding(project.core.fs.rootDir));
		// Use config default port if no port specified
		const finalPort = port ?? config?.defaultPort ?? 6420;
		const { hostname, address } = resolvedHost ?? (await resolveBrowserHost(config?.browserHostname));
		// A browser sends the name it used to reach this server in the Host header. Another website
		// can point its own name at this machine, so only these names are trusted: the selected host,
		// the address it resolved to, and the loopback names. The port is not compared, so a
		// forwarded port keeps working.
		if (this.setup && !isLoopbackBrowserHostname(address)) throw new Error("Setup requires a loopback address.");
		const allowedHostnames = new Set([hostname, address, "localhost", "127.0.0.1", "::1"]);
		// A listener on every address is reached through any of this machine's IP addresses. An IP
		// address always leads to the machine it names, so that listener accepts every IP address.
		const wildcardListener = address === "0.0.0.0" || address === "::";
		const rejectUntrustedBrowserRequest = (req: Request): Response | undefined => {
			const host = req.headers.get("host");
			if (!host || /[\s/?#@\\]/.test(host)) return new Response("Forbidden", { status: 403 });
			let authority: URL;
			try {
				authority = new URL(`http://${host}`);
			} catch {
				return new Response("Forbidden", { status: 403 });
			}
			const requestHostname = authority.hostname.replace(/^\[(.*)\]$/, "$1");
			if (
				(!allowedHostnames.has(requestHostname) && !(wildcardListener && net.isIP(requestHostname))) ||
				(req.headers.has("origin") && req.headers.get("origin") !== authority.origin)
			) {
				return new Response("Forbidden", { status: 403 });
			}
			return undefined;
		};

		// Check if browser should open (config setting or CLI override)
		// Default to true if autoOpenBrowser is not explicitly set to false
		const shouldOpenBrowser = openBrowser && (config?.autoOpenBrowser ?? true);

		try {
			this.loopbackOnly = isLoopbackBrowserHostname(address);
			if (!this.loopbackOnly) {
				console.warn(
					pc.bold(
						pc.red(
							`\n${"=".repeat(72)}\n${REMOTE_ACCESS_WARNING}\nListening address: ${address}, port ${finalPort || "chosen at startup"}\n${"=".repeat(72)}\n`,
						),
					),
				);
			}
			const serveOptions = {
				port: finalPort,
				hostname: address,
				development: process.env.NODE_ENV === "development",
				routes: this.routes(rejectUntrustedBrowserRequest),
				fetch: async (req: Request, server: Server<ProjectSocketData>) => {
					const url = new URL(req.url);
					const rejected = rejectUntrustedBrowserRequest(req);
					if (rejected) return rejected;
					if (this.configuring) return new Response("Workspace change in progress.", { status: 409 });
					if (this.staleSession(req)) return this.stale();
					if (url.pathname === GROMA_PLUGIN_PREFIX || url.pathname.startsWith(`${GROMA_PLUGIN_PREFIX}/`)) {
						return this.serveArchitecture(req, url.pathname, server);
					}
					const res = this.handleRequest(req, server);

					// Disable caching for GET/HEAD so browser always fetches latest content
					if (res && (req.method === "GET" || req.method === "HEAD")) {
						applyNoStoreHeaders(res.headers);
					}

					return res;
				},
				error(error: Error) {
					console.error("Server Error:", error);
					return new Response("Internal Server Error", { status: 500 });
				},
				websocket: {
					open(ws: ServerWebSocket<ProjectSocketData>) { ws.data.project.connect(ws); },
					message(ws: ServerWebSocket<ProjectSocketData>) { ws.send("pong"); },
					close(ws: ServerWebSocket<ProjectSocketData>) { ws.data.project.disconnect(ws); },
				},
				/* biome-ignore format: keep cast on single line below for type narrowing */
			};
			const devAssetRoot = resolve(import.meta.dir, "../../..");
			const defaultDevAssetDir =
				!Bun.isStandaloneExecutable &&
				!existsSync(join(process.cwd(), "bunfig.toml")) &&
				existsSync(join(devAssetRoot, "bunfig.toml"))
					? devAssetRoot
					: undefined;
			const bundleAssetDirectory = process.env[BUNDLE_ASSET_DIR_ENV]?.trim() || defaultDevAssetDir;
			if (bundleAssetDirectory) {
				this.runtimeWorkingDirectory = process.cwd();
				process.chdir(bundleAssetDirectory);
			}

			try {
				this.server = Bun.serve(
					serveOptions as unknown as Parameters<typeof Bun.serve>[0],
				) as Server<ProjectSocketData>;
				this.rebuildRoutes = () => this.server?.reload({ routes: this.routes(rejectUntrustedBrowserRequest) });
			} catch (error) {
				this.restoreRuntimeWorkingDirectory();
				throw error;
			}
			runUiStartup();
			// Port 0 asks for any free port, so the address uses the port the server got.
			const url =
				browserUrl(address, this.getPort() ?? finalPort) +
				(this.loopbackOnly && this.workspace?.projects.length === 0 ? "/projects" : "");
			console.log(`🚀 DevKit browser interface running at ${url}`);
			console.log(
				this.workspace
					? `📊 Workspace: ${this.workspace.projects.length} projects`
					: `📊 Project: ${config?.projectName ?? "Untitled Project"}`,
			);
			console.log("⏹️  Press Ctrl+C to stop the server");

			if (shouldOpenBrowser) {
				console.log("🌐 Opening browser...");
				await this.openBrowser(url);
			} else {
				console.log("💡 Open your browser and navigate to the URL above");
			}
		} catch (error) {
			// Handle port already in use error
			const errorCode = (error as { code?: string })?.code;
			const errorMessage = (error as Error)?.message;
			if (errorCode === "EADDRINUSE" || errorMessage?.includes("address already in use")) {
				console.error(`\n❌ Error: Port ${finalPort} is already in use. Use --port to specify a different port.\n`);
				process.exit(1);
			}

			// Handle other errors
			console.error("❌ Failed to start server:", errorMessage || error);
			process.exit(1);
		}
	}

	private restoreRuntimeWorkingDirectory(): void {
		if (!this.runtimeWorkingDirectory) return;
		process.chdir(this.runtimeWorkingDirectory);
		this.runtimeWorkingDirectory = null;
	}

	stop(): Promise<void> {
		this.stopping ??= this.stopServer().finally(() => {
			this.stopping = undefined;
		});
		return this.stopping;
	}

	private async stopServer(): Promise<void> {
		// Stop accepting new requests, then let the accepted handlers finish with their Core.
		this.rebuildRoutes = undefined;
		this.recordConnections.abort();
		this.recordConnections = new AbortController();
		const drained = this.server?.stop();
		const gromaStopped = this.gromaPlugin.stop();
		const projects = this.standaloneProject ? [this.standaloneProject] : [...this.projects.values()];
		for (const project of projects) project.closeSockets();
		try {
			await Promise.all([drained, gromaStopped]);
		} finally {
			await Promise.all(projects.map((project) => project.stop()));
			this.projects.clear();
			this.restoreRuntimeWorkingDirectory();
			if (this.server) console.log("Server stopped");
			this.server = null;
		}
	}

	private async openBrowser(url: string): Promise<void> {
		try {
			await launchBrowser(url);
		} catch (error) {
			console.warn("⚠️  Failed to open browser automatically:", error);
			console.log("💡 Please open your browser manually and navigate to the URL above");
		}
	}

	private handleRequest(req: Request, server: Server<ProjectSocketData>): Response | undefined {
		const url = new URL(req.url);
		const path = url.pathname;
		const opensSocket = req.headers.get("upgrade")?.toLowerCase() === "websocket";
		let project = this.standaloneProject;
		if (this.workspace) {
			const id = projectIdFromPath(path);
			if (!id) {
				// The workspace root has only the pages in WORKSPACE_PAGE_ROUTERS (src/features/workspaces/web/lib/workspace.ts), served by
				// `routes`. Any other page address there opens the Overview. API calls and sockets need a project.
				const readsPage = (req.method === "GET" || req.method === "HEAD") && !opensSocket && !isApiAddress(path);
				if (readsPage) return Response.redirect("/", 302);
				return Response.json({ error: "A workspace project is required for this address." }, { status: 400 });
			}
			project = this.projects.get(id);
			if (!project) {
				const entry = this.workspace.projects.find((item) => item.id === id);
				return Response.json({ error: entry?.error ?? `Unknown workspace project: ${id}` }, { status: 404 });
			}
		}
		if (project && opensSocket && (!this.workspace || path === `${project.basePath}/ws`)) {
			if (!this.current(project)) return this.stale();
			const conflict = directoryConflict(project);
			if (conflict) return conflict;
			const overview = Boolean(this.workspace) && url.searchParams.get("view") === "overview";
			if (server.upgrade(req, { data: { project, overview } })) return undefined;
			return new Response("WebSocket upgrade failed", { status: 400 });
		}
		return new Response("Not Found", { status: 404 });
	}
}
