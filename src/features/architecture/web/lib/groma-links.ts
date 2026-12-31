import { projectPageBase } from "../../../workspaces/web/lib/workspace.ts";
import type { GromaProjectLink, GromaReference } from "../../types/groma.ts";

/** DevKit URLs keep DevKit project IDs, even when Groma is not installed yet. */
export function architectureLink(reference: GromaReference, overviewProject?: string, scopeId?: string): string {
	const base = scopeId ? projectPageBase(scopeId) : "";
	const child = overviewProject && overviewProject !== (scopeId ?? ".");
	const id = child ? `${overviewProject}::${reference.id}` : reference.id;
	return `${base}/architecture?${new URLSearchParams({ [reference.kind]: id })}`;
}

/**
 * A flow opens on the map of the project that owns it, the task's project: a combined map can leave out a child
 * project's flows. Each map page has its own router, so the map of another project is a page load.
 */
export function flowLink(flowId: string, overviewProject?: string, scopeId?: string) {
	const search = `?${new URLSearchParams({ flow: flowId })}`;
	if (overviewProject && overviewProject !== (scopeId ?? ".")) {
		return { to: `${projectPageBase(overviewProject)}/architecture${search}`, reloadDocument: true };
	}
	return { to: `${scopeId ? projectPageBase(scopeId) : ""}/architecture${search}` };
}

const MAP_IDS = new Set(["actor", "system", "container", "component", "group", "draft", "flow"]);
// Task panels, project routing, search and embedding belong to the host.
const MAP_OPTIONS = new Set([
	"from",
	"revision",
	"revisions",
	"step",
	"tab",
	"line",
	"tag",
	"not",
	"match",
	"view",
	"hide",
	"hud",
	"theme",
	"inset",
]);

/** Only the map receives Groma keys. An unmatched project must not select a different checkout. */
export function gromaMapSelection(
	search: string,
	links: GromaProjectLink[] = [],
	publishedOwner?: string,
): string | undefined {
	const params = new URLSearchParams(search);
	const selection = new URLSearchParams();
	const projects = new Map(links.map(({ devkitId, gromaKey }) => [devkitId, gromaKey]));
	function mapId(id: string) {
		const separator = id.indexOf("::");
		if (separator < 0) return publishedOwner && publishedOwner !== "." ? `${publishedOwner}::${id}` : id;
		const key = projects.get(id.slice(0, separator));
		return key && key + id.slice(separator);
	}

	// The last selected element owns the details pane. Preserve order and repeated values.
	for (const [name, value] of params) {
		if (publishedOwner && ["revision", "revisions", "from"].includes(name)) continue;
		if (MAP_IDS.has(name)) {
			if (!value) continue;
			const mapped = mapId(value);
			if (!mapped) return undefined;
			selection.append(name, mapped);
		} else if (name === "relationship") {
			const [source, target, extra] = value.split("/");
			if (!source || !target || extra !== undefined) continue;
			const from = mapId(source);
			const to = mapId(target);
			if (!from || !to) return undefined;
			selection.append(name, `${from}/${to}`);
		} else if (name === "file") {
			// Root files can have a directory named after a child. Only translate a qualified component's prefix.
			const component = params.getAll("component").at(-1);
			const project = component?.includes("::") ? component.split("::")[0] : undefined;
			const key = project && projects.get(project);
			selection.append(
				name,
				project && key && value.startsWith(`${project}/`) ? key + value.slice(project.length) : value,
			);
		} else if (MAP_OPTIONS.has(name)) {
			selection.append(name, value);
		}
	}
	return selection.toString();
}
