import { readdir } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { hasArchitecture } from "@devkit/architecture/references";
import { directory, marker, workspaceMarker } from "../../../shared/external-storage.ts";
import { FileSystem } from "./operations.ts";
import type { WorkspaceProject } from "./workspace.ts";

export interface Group {
	id: string;
	kind: "organization" | "project";
	members: string[];
}
export interface Registry {
	version: 1;
	id?: string;
	groups: Group[];
}
export function registry(root: string): Registry {
	const data = marker(root, workspaceMarker);
	if (!data || (data.id !== undefined && typeof data.id !== "string")) throw new Error("Invalid workspace marker.");
	const groups: Group[] = data.groups === undefined ? [] : data.groups;
	if (!Array.isArray(groups)) throw new Error("Invalid workspace groups.");
	const ids = new Set<string>();
	const children = new Set<string>();
	for (const group of groups) {
		if (
			!group ||
			!["project", "organization"].includes(group.kind) ||
			typeof group.id !== "string" ||
			!/^[a-z][a-z0-9-]{0,62}$/.test(group.id) ||
			ids.has(group.id) ||
			!Array.isArray(group.members) ||
			!group.members.length
		)
			throw new Error("Invalid scope registration.");
		ids.add(group.id);
		for (const member of group.members) {
			if (typeof member !== "string" || !/^[a-z][a-z0-9-]{0,62}$/.test(member) || children.has(member))
				throw new Error("Invalid or ambiguous membership.");
			children.add(member);
		}
	}
	return { ...data, groups };
}

/** Config owns active bindings. The marker owns only membership, retained across detach/restore. */
export async function scopeTree(root: string, repositories: WorkspaceProject[], selected?: string) {
	const { groups } = registry(root);
	for (const entry of repositories) entry.kind = "repository";
	if (!groups.length && !selected) return repositories;
	const stored = new Set(await readdir(directory(join(root, "projects"))));
	const nodes = new Map(repositories.map((item) => [item.id, item]));
	const parents = new Set<string>();
	for (const { id, kind, members } of groups) {
		if (stored.has(id)) throw new Error("Duplicate scope key.");
		const path = directory(join(root, "scopes", id));
		const node: WorkspaceProject = {
			id,
			kind,
			path,
			isSuperproject: true,
			hasOwnRecords: true,
			children: members.filter((key) => kind === "organization" || nodes.has(key)),
		};
		try {
			const config = await new FileSystem(path).loadConfig({ useCache: false });
			if (!config) throw new Error("Missing scope config.");
			node.name = config.projectName;
			node.hasGroma = hasArchitecture(path);
		} catch (error) {
			node.error = error instanceof Error ? error.message : String(error);
		}
		nodes.set(id, node);
		for (const key of members) parents.add(key);
	}
	for (const { kind, members } of groups) {
		for (const key of members) {
			if (kind === "organization" ? nodes.get(key)?.kind !== "project" : !stored.has(key))
				throw new Error("Invalid membership target.");
		}
	}
	const result: WorkspaceProject[] = [];
	function visit(id: string, parent?: WorkspaceProject) {
		const node = nodes.get(id);
		if (!node) throw new Error("Unknown workspace scope.");
		node.treePath = parent ? `${parent.treePath}/${id}` : id;
		node.relativePath = selected
			? relative(selected, node.path).split("\\").join("/")
			: `./${node.kind === "repository" ? "projects" : "scopes"}/${id}`;
		if (parent) {
			node.parentId = parent.id;
			node.domainName = parent.name;
			node.ancestors = [...(parent.ancestors ?? []), { id: parent.id, name: parent.name ?? parent.id }];
		}
		result.push(node);
		for (const child of node.children ?? []) visit(child, node);
	}
	if (selected) {
		const scope = nodes.get(basename(selected));
		if (!scope?.isSuperproject) throw new Error("Unknown workspace scope.");
		for (const id of scope.children ?? []) visit(id);
	} else {
		for (const id of nodes.keys()) if (!parents.has(id)) visit(id);
	}
	return result;
}
