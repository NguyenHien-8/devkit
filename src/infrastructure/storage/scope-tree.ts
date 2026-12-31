import { readdir } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { hasArchitecture } from "@devkit/architecture/references";
import { directory, sourceBinding } from "../../../shared/external-storage.ts";
import { FileSystem } from "./operations.ts";
import { registry } from "./scope-registry.ts";
import type { WorkspaceProject } from "./workspace.ts";

/** Config owns active bindings. The marker owns only membership, retained across detach/restore. */
export async function scopeTree(root: string, repositories: WorkspaceProject[], selected?: string) {
	const { groups } = registry(root);
	for (const entry of repositories) entry.kind = "repository";
	const active = new Set(repositories.map((item) => item.id));
	if (active.size !== repositories.length) throw new Error("Duplicate repository key.");
	const sources = new Set<string>();
	const identities = new Set<string>();
	for (const entry of repositories) {
		if (!entry.sourceRoot) continue;
		const binding = sourceBinding(entry.path);
		if (!binding || sources.has(binding.source) || identities.has(binding.identity))
			throw new Error("Duplicate or missing checkout binding.");
		sources.add(binding.source);
		identities.add(binding.identity);
	}
	const stored = new Set(await readdir(directory(join(root, "projects"))));
	const nodes = new Map(repositories.map((item) => [item.id, item]));
	const parents = new Set<string>();
	for (const { id, kind, members } of groups) {
		if (stored.has(id) || nodes.has(id)) throw new Error("Duplicate scope key.");
		const path = join(root, "scopes", id);
		const node: WorkspaceProject = {
			id,
			kind,
			path,
			isSuperproject: true,
			hasOwnRecords: true,
			children: members.filter((key) => kind === "organization" || active.has(key)),
		};
		try {
			directory(path);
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
		if (!scope?.isSuperproject || scope.error || relative(scope.path, selected))
			throw new Error("Unknown workspace scope.");
		for (const id of scope.children ?? []) visit(id);
	} else {
		for (const id of nodes.keys()) if (!parents.has(id)) visit(id);
	}
	return result;
}
