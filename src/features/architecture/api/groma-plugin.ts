import { realpath } from "node:fs/promises";
import type { Site } from "@devkit/architecture";
import { EMPTY_WORK_SOURCE, type WorkSource } from "@devkit/work-source";
import { scanSource } from "../../../../shared/external-storage.ts";
import type { BrowserProject } from "../../../app/api/project.ts";
import type { WorkspaceProject } from "../../../infrastructure/storage/workspace.ts";
import { getVersion } from "../../../infrastructure/system/version.ts";
import { directoryHasGroma } from "../domain/groma-references.ts";
import { architectureRegistry, architectureWorkSource } from "../services/architecture-work.ts";
import type { GromaProjectLink, GromaStatusResponse } from "../types/groma.ts";

export const GROMA_PLUGIN_PREFIX = "/plugins/groma";
export function hasGromaArchitecture(rootDir: string, subprojects?: readonly WorkspaceProject[]): boolean {
	if (directoryHasGroma(rootDir)) return true;
	return Boolean(subprojects?.some((entry) => !entry.error && (entry.hasGroma || directoryHasGroma(entry.path))));
}

export interface ArchitectureBrowserOptions {
	scan?: boolean;
	themeFiles?: readonly string[];
}

function waitsForArchitecture(path: string): boolean {
	return path !== "/" && /^(?:\/projects\/[^/]+)?(?:\/linked\/[^/]+)?\/(?:ready|startup-events|events)?$/.test(path);
}

/** One lazy, in-process architecture router per DevKit server. */
export class GromaPluginHost {
	basePath = GROMA_PLUGIN_PREFIX;
	private site?: Promise<Site>;
	constructor(
		private readonly rootDir: string,
		private readonly getProjects: () => Iterable<BrowserProject>,
		private readonly workspace?: () => readonly WorkspaceProject[] | undefined,
		private readonly options: ArchitectureBrowserOptions = {},
	) {}
	private isProjectInitialized(projectId?: string): boolean {
		if (projectId) {
			for (const project of this.getProjects()) {
				if (project.id === projectId) {
					return directoryHasGroma(project.core.fs.rootDir);
				}
			}
		}
		if (directoryHasGroma(this.rootDir)) return true;
		for (const project of this.getProjects()) {
			if (directoryHasGroma(project.core.fs.rootDir)) return true;
		}
		return false;
	}

	private async resolveMapProjects(projectId?: string) {
		const idsByRoot = new Map<string, string>();
		for (const project of this.getProjects()) {
			if (!project.id || project.id === ".") continue;
			const root = await realpath(project.core.fs.rootDir).catch(() => null);
			if (root) idsByRoot.set(root, project.id);
		}
		if (!idsByRoot.size) return {};

		const { listProjects } = await import("@devkit/architecture");
		const registry = await this.registry();
		const workspace = await listProjects(this.rootDir, registry);
		let mountKey: string | undefined;
		let onMap = workspace;
		if (projectId && projectId !== ".") {
			const mount = workspace.find((item) => idsByRoot.get(item.root) === projectId);
			if (!mount) return {};
			mountKey = mount.key;
			// A nested map assigns keys again, without collisions from other branches.
			const hasChildren = workspace.some((item) => item.treePath.startsWith(`${mount.treePath}/`));
			onMap = hasChildren ? await listProjects(mount.root, registry) : [];
		}

		const projectLinks: GromaProjectLink[] = [];
		for (const item of onMap) {
			const devkitId = idsByRoot.get(item.root);
			if (devkitId) projectLinks.push({ devkitId, gromaKey: item.key });
		}
		return { mountKey, projectLinks };
	}

	async getStatus({ projectId }: { projectId?: string } = {}): Promise<GromaStatusResponse> {
		return {
			...(await this.resolveMapProjects(projectId)),
			engineVersion: await getVersion(),
			architectureInitialized: this.isProjectInitialized(projectId),
			running: !!this.site,
		};
	}
	private async workSourceFor(root: string): Promise<WorkSource> {
		const project = await this.resolveProjectForRoot(root);
		if (!project) return EMPTY_WORK_SOURCE;
		return architectureWorkSource(project.core);
	}
	private async resolveProjectForRoot(rawRoot: string | null): Promise<BrowserProject | null> {
		if (!rawRoot) return null;
		const wanted = await realpath(rawRoot).catch(() => null);
		if (!wanted) return null;
		for (const project of this.getProjects()) {
			if ((await realpath(project.core.fs.rootDir).catch(() => null)) === wanted) return project;
		}
		return null;
	}

	// A standalone browser has exactly one project. Model paths never extend its registry.
	private async registry() {
		return architectureRegistry(this.rootDir, this.workspace?.() ?? []);
	}

	private readonly registered = async (root: string) => Boolean(await this.resolveProjectForRoot(root));
	private readonly canRead = async (root: string) => {
		// A workspace without its own records can still display the combined map.
		if (this.workspace?.() && root === this.rootDir) return true;
		return this.registered(root);
	};
	private readonly sourceAvailable = async (root: string) => {
		try {
			scanSource(root);
			return true;
		} catch {
			return false;
		}
	};

	private async openSite() {
		const { createWebSiteRouter } = await import("@devkit/architecture");
		try {
			const router = await createWebSiteRouter(this.rootDir, {
				basePath: this.basePath,
				registry: await this.registry(),
				themeFiles: this.options.themeFiles,
				scan: this.options.scan === false ? false : undefined,
				canRead: this.canRead,
				canWrite: this.registered,
				canScan: this.sourceAvailable,
				canManagePlugins: this.sourceAvailable,
				workSourceFor: (root) => this.workSourceFor(root),
			});
			void router.open();
			return router;
		} catch (error) {
			this.site = undefined;
			throw error;
		}
	}
	async handleRequest(req: Request, disableTimeout?: (req: Request) => void): Promise<Response> {
		if (!(await this.canRead(this.rootDir))) {
			await this.stop();
			return new Response("Project access denied", { status: 403 });
		}
		const incoming = new URL(req.url);
		const suffix = incoming.pathname.slice(this.basePath.length);
		if (suffix.startsWith("//") || suffix.includes("\\")) {
			return new Response("Invalid architecture path", { status: 400 });
		}
		if (suffix === "" || (/^\/(?:projects|linked)\/[^/]+$/.test(suffix) && !suffix.endsWith("/"))) {
			return Response.redirect(`${incoming.pathname}/${incoming.search}`, 302);
		}

		// Progress is sent on a separate connection. The readiness request stays silent
		// until scanning and layout finish. A mounted project's first page also waits for open().
		if (
			(req.method === "GET" && waitsForArchitecture(suffix)) ||
			(req.method === "POST" && /^(?:\/projects\/[^/]+)?(?:\/linked\/[^/]+)?\/scan$/.test(suffix))
		)
			disableTimeout?.(req);
		this.site ??= this.openSite();
		const site = await this.site;
		return site.fetch(req);
	}

	async stop() {
		const site = await this.site?.catch(() => undefined);
		this.site = undefined;
		await site?.close();
	}
}
