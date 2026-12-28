import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import type { Site } from "@devkit/architecture";
import { EMPTY_WORK_SOURCE, type WorkSource } from "@groma/work-source";
import { architectureWorkSource } from "../core/architecture-work.ts";
import { directoryHasGroma } from "../core/groma-references.ts";
import type { WorkspaceProject } from "../file-system/workspace.ts";
import type { GromaProjectLink, GromaStatusResponse } from "../types/groma.ts";
import { getVersion } from "../utils/version.ts";
import { type EphemeralGromaThemes, writeEphemeralGromaThemes } from "./groma-themes.ts";
import type { BrowserProject } from "./project.ts";

export const GROMA_PLUGIN_PREFIX = "/plugins/groma";
export function hasGromaArchitecture(rootDir: string, subprojects?: readonly WorkspaceProject[]): boolean {
	if (directoryHasGroma(rootDir)) return true;
	return Boolean(subprojects?.some((entry) => !entry.error && (entry.hasGroma || directoryHasGroma(entry.path))));
}

async function listGromaProjects(root: string) {
	const { listProjects } = await import("@devkit/architecture");
	return listProjects(root);
}
function rewriteGromaHtmlForMount(html: string): string {
	return html
		.replaceAll('href="/?', `href="${GROMA_PLUGIN_PREFIX}/?`)
		.replaceAll('href="/"', `href="${GROMA_PLUGIN_PREFIX}/"`)
		.replaceAll('href="/projects/', `href="${GROMA_PLUGIN_PREFIX}/projects/`)
		.replaceAll('href="/linked/', `href="${GROMA_PLUGIN_PREFIX}/linked/`)
		.replaceAll('"href":"/"', `"href":"${GROMA_PLUGIN_PREFIX}/"`)
		.replaceAll('"href":"/projects/', `"href":"${GROMA_PLUGIN_PREFIX}/projects/`)
		.replaceAll('"workspaceUrl":"/"', `"workspaceUrl":"${GROMA_PLUGIN_PREFIX}/"`)
		.replaceAll('"switchHref":"/projects/', `"switchHref":"${GROMA_PLUGIN_PREFIX}/projects/`)
		.replaceAll('"switchHref":"/linked/', `"switchHref":"${GROMA_PLUGIN_PREFIX}/linked/`);
}

/** One lazy, in-process architecture router per DevKit server. */
export class GromaPluginHost {
	private site?: Promise<Site>;
	private ephemeralThemes?: EphemeralGromaThemes;
	constructor(
		private readonly rootDir: string,
		private readonly getProjects: () => Iterable<BrowserProject>,
	) {}
	private isProjectInitialized(projectId?: string): boolean {
		if (projectId) {
			for (const project of this.getProjects()) {
				if (project.id === projectId) {
					return directoryHasGroma(project.core.filesystem.rootDir);
				}
			}
		}
		if (directoryHasGroma(this.rootDir)) return true;
		for (const project of this.getProjects()) {
			if (directoryHasGroma(project.core.filesystem.rootDir)) return true;
		}
		return false;
	}

	private async resolveMapProjects(projectId?: string) {
		const idsByRoot = new Map<string, string>();
		for (const project of this.getProjects()) {
			if (!project.id || project.id === ".") continue;
			const root = await realpath(project.core.filesystem.rootDir).catch(() => null);
			if (root) idsByRoot.set(root, project.id);
		}
		if (!idsByRoot.size) return {};

		const workspace = await listGromaProjects(this.rootDir);
		let mountKey: string | undefined;
		let onMap = workspace;
		if (projectId && projectId !== ".") {
			const mount = workspace.find((item) => idsByRoot.get(item.root) === projectId);
			if (!mount) return {};
			mountKey = mount.key;
			// A nested map assigns keys again, without collisions from other branches.
			const hasChildren = workspace.some((item) => item.treePath.startsWith(`${mount.treePath}/`));
			onMap = hasChildren ? await listGromaProjects(mount.root) : [];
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
		const wanted = await realpath(rawRoot).catch(() => resolve(rawRoot));
		for (const project of this.getProjects()) {
			const candidate = await realpath(project.core.filesystem.rootDir).catch(() =>
				resolve(project.core.filesystem.rootDir),
			);
			if (candidate === wanted) return project;
		}
		return null;
	}

	private async openSite() {
		const { createWebSiteRouter } = await import("@devkit/architecture");
		const themes = await writeEphemeralGromaThemes();
		this.ephemeralThemes = themes;
		try {
			const router = await createWebSiteRouter(this.rootDir, {
				scan: false,
				themeFiles: themes.files,
				workSourceFor: (root) => this.workSourceFor(root),
			});
			void router.open();
			return router;
		} catch (error) {
			await themes.cleanup();
			this.site = undefined;
			throw error;
		}
	}
	async handleRequest(req: Request, disableTimeout?: (req: Request) => void): Promise<Response> {
		const incoming = new URL(req.url);
		const suffix = incoming.pathname.slice(GROMA_PLUGIN_PREFIX.length);
		if (suffix.startsWith("//") || suffix.includes("\\")) {
			return new Response("Invalid Groma path", { status: 400 });
		}
		if (suffix === "" || (/^\/(?:projects|linked)\/[^/]+$/.test(suffix) && !suffix.endsWith("/"))) {
			return Response.redirect(`${incoming.pathname}/${incoming.search}`, 302);
		}

		const url = new URL(req.url);
		url.pathname = suffix;
		if (req.headers.get("accept")?.includes("text/event-stream") || suffix.endsWith("events")) disableTimeout?.(req);
		this.site ??= this.openSite();
		const site = await this.site;
		const upstream = await site.fetch(new Request(url, req));
		const responseHeaders = new Headers(upstream.headers);
		const location = responseHeaders.get("location");
		if (location?.startsWith("/")) {
			responseHeaders.set("location", `${GROMA_PLUGIN_PREFIX}${location}`);
		}

		if (responseHeaders.get("content-type")?.includes("text/html")) {
			const html = rewriteGromaHtmlForMount(await upstream.text());
			responseHeaders.delete("content-length");
			return new Response(html, { status: upstream.status, headers: responseHeaders });
		}

		return new Response(upstream.body, {
			status: upstream.status,
			headers: responseHeaders,
		});
	}

	async stop() {
		const site = await this.site?.catch(() => undefined);
		this.site = undefined;
		try {
			await site?.close();
		} finally {
			await this.ephemeralThemes?.cleanup();
			this.ephemeralThemes = undefined;
		}
	}
}
