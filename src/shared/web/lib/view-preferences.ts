import { TASK_FILTER_KEYS } from "../../../features/tasks/web/lib/task-filters.ts";
import {
	type BrowserWorkspace,
	projectIdFromPath,
	projectPageBase,
	projectPagePaths,
	workspacePageAddresses,
} from "../../../features/workspaces/web/lib/workspace.ts";

// Each document serves one root. A workspace member and its combined All tasks view have different preferences.
let root = "devkit";
export const browserView: { reopened: boolean; scope: string } = { reopened: false, scope: "" };

export function readView(name: string, pageScope = browserView.scope): string | null {
	try {
		return globalThis.localStorage?.getItem(`${root}${pageScope}.${name}`) ?? null;
	} catch {
		return null;
	}
}

export function rememberView(name: string, value: string, pageScope = browserView.scope): void {
	try {
		globalThis.localStorage?.setItem(`${root}${pageScope}.${name}`, value);
	} catch {
		// Private windows and managed browsers may block storage.
	}
}

const viewKeys = new Set([
	...TASK_FILTER_KEYS,
	"state",
	"lane",
	"projectFilter",
	"archived",
	"project",
	"q",
	"days",
	"tab",
]);

function filtersOf(search: string): string {
	const filters = new URLSearchParams();
	for (const [key, value] of new URLSearchParams(search)) {
		if (viewKeys.has(key)) filters.append(key, value);
	}
	return filters.size ? `?${filters}` : "";
}

/** Restore only pages still served by this root. An old workspace member may no longer be present. */
function savedPage(workspace: BrowserWorkspace, memberBase = ""): string {
	const saved = readView("page", memberBase);
	if (!saved) return "/";
	try {
		const url = new URL(saved, window.location.origin);
		if (url.origin !== window.location.origin) return "/";
		const path = url.pathname;
		if (memberBase && !path.startsWith(memberBase + "/")) return "/";
		const address = path + filtersOf(url.search);
		if (workspace.mode === "single") return projectPagePaths.includes(path) ? address : "/";
		const id = projectIdFromPath(path);
		const member = workspace.projects.find((project) => project.id === id);
		if (id && id !== "." && (!member || member.error)) return "/";
		if ((!id || member?.isSuperproject) && workspacePageAddresses(id).some((page) => page.address === path))
			return address;
		if (id) {
			const base = projectPageBase(id);
			if (path === base || projectPagePaths.some((page) => base + page === path)) return address;
		}
	} catch {
		// Ignore an invalid saved address.
	}
	return "/";
}

/** Called before choosing the router. A direct link, Back, reload or sidebar click keeps its own address. */
export function openBrowserView(workspace: BrowserWorkspace): void {
	root = workspace.viewKey ? `devkit.${workspace.viewKey}` : "devkit";

	const { location, history, document } = window;
	const atRoot = location.pathname === "/" && !location.hash;
	browserView.reopened = atRoot && location.search === "?reopened";
	const fresh = atRoot && !location.search && !history.state && !document.referrer.startsWith(`${location.origin}/`);
	if (browserView.reopened || (fresh && workspace.viewKey)) {
		history.replaceState(null, "", savedPage(workspace));
	}
	if (workspace.mode === "workspace" && !location.search && !location.hash) {
		const id = projectIdFromPath(location.pathname);
		if (
			id &&
			location.pathname === projectPageBase(id) &&
			workspace.projects.some((entry) => entry.id === id && !entry.isSuperproject && !entry.error)
		) {
			const address = savedPage(workspace, location.pathname);
			if (address !== "/") history.replaceState(null, "", address);
		}
	}
	browserView.scope = "";
}

export function workspaceScope(id?: string): string {
	return id ? `${projectPageBase(id)}/workspace` : "";
}

function currentPage() {
	if (!globalThis.window?.location) return;
	const { pathname, search } = window.location;
	if (new URLSearchParams(search).has("task")) return;
	// Project IDs can also be page names. Match only the route inside the project.
	const id = projectIdFromPath(pathname);
	const base = id ? projectPageBase(id) : "";
	const route = pathname.slice(base.length);
	if (/^\/(tasks|board|flow)\//.test(route)) return;
	const page = route.replace(/\/(documentation|decisions)\/.+$/, "/$1");
	return { path: base + page, filters: filtersOf(search), tasks: /^\/(tasks|board|flow)$/.test(page) };
}

export function rememberBrowserPage(): void {
	const page = currentPage();
	if (!page) return;
	if (page.path === "/projects") return;
	rememberView("page", page.path + page.filters, "");
	if (browserView.scope) rememberView("page", page.path + page.filters);
	if (page.tasks) rememberView("tasks.filters", page.filters);
}

export function rememberedTaskFilters(pageScope = browserView.scope): string {
	// The sidebar renders before the effect that saves the latest edit.
	const current = pageScope === browserView.scope ? currentPage() : undefined;
	if (current?.tasks) return current.filters;
	return filtersOf(readView("tasks.filters", pageScope) ?? "");
}
