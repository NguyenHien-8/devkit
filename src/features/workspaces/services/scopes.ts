import { basename, dirname, join, relative } from "node:path";
import {
	directory,
	directoryIdentity,
	externalWorkspace,
	scopeWorkspace,
	sourceBinding,
} from "../../../../shared/external-storage.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { assertActiveDataRoot } from "../../../infrastructure/storage/find-devkit-root.ts";
import { FileSystem } from "../../../infrastructure/storage/operations.ts";
import { registry } from "../../../infrastructure/storage/scope-registry.ts";
import { exists } from "../../../infrastructure/storage/storage-transfer.ts";
import { resolveSubprojectTree, type WorkspaceProject } from "../../../infrastructure/storage/workspace.ts";
import { getRevision } from "../../../shared/revision.ts";
import { findWorkspaceProject } from "./workspace.ts";

export interface Scope extends WorkspaceProject {
	kind: "workspace" | "organization" | "project" | "repository";
	revision: string;
}
export function describeScope({
	id,
	kind,
	name,
	parentId,
	revision,
	sourceUnavailable,
	error,
	treePath,
	children,
}: Scope) {
	return { id, kind, name, parentId, treePath, children, revision, available: !error && !sourceUnavailable };
}

export async function scopes(workspace: string, confined = false): Promise<Scope[]> {
	const root = directory(workspace);
	await assertActiveDataRoot(root);
	const config = await new FileSystem(root).loadConfig({ useCache: false });
	if (!config) throw new Error("Open a configured DevKit project or workspace.");
	const external = externalWorkspace(root);

	const owner = scopeWorkspace(root) ?? sourceBinding(root)?.workspace;
	if (owner) {
		const all = await scopes(owner, confined);
		const self = all.find((s) => s.id === basename(root) && !relative(s.path, root));
		if (!self || self.error) throw new Error("Unknown or detached scope.");
		return subtree(all, self);
	}
	const projects = await resolveSubprojectTree(root, confined);
	const data = external ? registry(root) : undefined;
	const workspaceId = data?.id;
	const all: WorkspaceProject[] = [
		{ id: ".", name: config.projectName, path: root, isSuperproject: external || projects.length > 0 },
		...projects,
	];
	return all.map((entry): Scope => {
		if (entry.error) return { ...entry, kind: entry.kind ?? "project", revision: "", sourceUnavailable: true };
		const binding = sourceBinding(entry.path);
		const revision = getRevision(
			JSON.stringify([
				workspaceId,
				entry.id,
				entry.treePath,
				entry.kind,
				entry.children,
				entry.ancestors?.map((a) => [a.id, data?.groups.find((g) => g.id === a.id)?.generation]),
				data?.groups.find((g) => g.id === entry.id)?.generation,
				entry.name,
				directoryIdentity(entry.path),
				binding,
				entry.sourceUnavailable,
			]),
		);
		return {
			...entry,
			kind: entry.kind ?? (entry.id === "." && entry.isSuperproject ? "workspace" : "project"),
			revision,
		};
	});
}

export function resolveScope(entries: Scope[], selector?: string, cwd?: string): Scope {
	const root = entries[0];
	if (!root) throw new Error("Missing workspace.");
	if (selector !== undefined) {
		if (selector === "." || selector === root.id) return root;
		const found = findWorkspaceProject(entries.slice(1), selector, root.path);
		if (!found || found.error) throw new Error("Unknown or detached scope.");
		return found as Scope;
	}
	if (cwd) {
		// A nested checkout or detached data directory must never inherit its parent's write scope.
		for (let path = directory(cwd); ; path = dirname(path)) {
			const matches = entries.filter(
				(entry) => !relative(entry.path, path) || (entry.sourceRoot && !relative(entry.sourceRoot, path)),
			);
			const [match] = matches;
			if (match) {
				if (matches.length !== 1 || match.error || match.sourceUnavailable)
					throw new Error("Ambiguous or unavailable scope.");
				return match;
			}
			if (path === dirname(path) || exists(join(path, ".git")) || resolveDevKitDirectory(path).configPath) break;
			if (externalWorkspace(root.path) && [join(root.path, "projects"), join(root.path, "scopes")].includes(path))
				break;
		}
	}
	if (!cwd && entries.length === 1) return root;
	throw new Error("Choose an explicit workspace scope.");
}

export function subtree(entries: Scope[], target: Scope) {
	return entries.filter((e) => target.id === "." || e.id === target.id || e.ancestors?.some((a) => a.id === target.id));
}
