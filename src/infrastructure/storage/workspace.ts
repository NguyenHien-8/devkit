import { existsSync, readFileSync, statSync } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { hasArchitecture as detectGromaBundle } from "@devkit/architecture/references";
import {
	externalWorkspace,
	ownerPath,
	registry,
	repositoryIds,
	scanSource,
	scopeWorkspace,
	sourceBinding,
} from "../../../shared/external-storage.ts";
import { relativeDisplayPath } from "../../../shared/text.ts";
import { DEFAULT_DIRECTORIES, DEFAULT_STATUSES } from "../../shared/constants/index.ts";
import { isWithin } from "../../shared/path-within.ts";
import { withRepositoryReads } from "../git/record-reader.ts";
import { resolveDevKitDirectory } from "./devkit-directory.ts";
import { FileSystem } from "./operations.ts";
import { scopeTree } from "./scope-tree.ts";

const MAX_WORKSPACE_DEPTH = 16;

export interface WorkspaceAncestor {
	id: string;
	name: string;
}

export interface WorkspaceProject {
	kind?: "workspace" | "organization" | "project" | "repository";
	sourceRoot?: string;
	sourceUnavailable?: boolean;
	id: string;
	path: string;
	relativePath?: string;
	treePath?: string;
	name?: string;
	parentId?: string;
	domainName?: string;
	ancestors?: WorkspaceAncestor[];
	children?: string[];
	isSuperproject?: boolean;
	hasOwnRecords?: boolean;
	hasGroma?: boolean;
	error?: string;
}

async function directoryIdentity(path: string): Promise<string> {
	try {
		const directory = await stat(path, { bigint: true });
		if (!directory.isDirectory()) throw new Error(`Not a project directory: ${path}`);
		return `${directory.dev}:${directory.ino}`;
	} catch (error) {
		const parent = dirname(path);
		if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === path) throw error;
		return `${await directoryIdentity(parent)}/${basename(path)}`;
	}
}

function slugifyProjectId(raw: string): string {
	const cleaned = raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^[-_]+|[-_]+$/g, "");
	return cleaned || "project";
}

function formatRelativePath(fromRoot: string, targetPath: string): string {
	const rel = relative(fromRoot, targetPath).replace(/\\/g, "/");
	return relativeDisplayPath(rel);
}

function detectOwnDevKitRecords(devkitDir: string | null): boolean {
	if (!devkitDir || !existsSync(devkitDir)) return false;
	for (const folder of [
		DEFAULT_DIRECTORIES.TASKS,
		DEFAULT_DIRECTORIES.DOCS,
		DEFAULT_DIRECTORIES.DECISIONS,
		DEFAULT_DIRECTORIES.DRAFTS,
	]) {
		if (existsSync(join(devkitDir, folder))) return true;
	}
	return false;
}

/** Accept either a workspace root directory or its config file path (`devkit/config.yml` or `devkit.config.yml`). */
export function resolveSuperprojectRoot(rootOrConfigPath: string): string {
	const resolved = resolve(rootOrConfigPath);
	try {
		if (statSync(resolved).isDirectory()) return resolved;
	} catch {
		// Fall through when pointing at an uncreated or file path.
	}
	const parent = dirname(resolved);
	if (resolveDevKitDirectory(parent).configPath === resolved) {
		return parent;
	}
	const grandparent = dirname(parent);
	if (resolveDevKitDirectory(grandparent).configPath === resolved) {
		return grandparent;
	}
	return parent;
}

async function resolveProjectTreeForPaths(
	rootDir: string,
	topLevelPaths: string[],
	confined = false,
): Promise<WorkspaceProject[]> {
	if (!topLevelPaths.length) return [];

	const rootResolution = resolveDevKitDirectory(rootDir);
	const external = externalWorkspace(rootDir);
	const data = external ? registry(rootDir) : undefined;
	const byPath = data
		? new Map(repositoryIds(rootDir, data).map((id) => [ownerPath(rootDir, id, data), id]))
		: undefined;
	const rootReal = await realpath(rootDir).catch(() => rootDir);
	const rootDataDir = rootResolution.devkitPath ?? join(rootReal, DEFAULT_DIRECTORIES.DEVKIT);
	const rootIdentity = await directoryIdentity(rootDataDir);

	const results: WorkspaceProject[] = [];
	const usedIds = new Map<string, string>();
	const usedNames = new Map<string, string>();
	const mountedAcrossBranches = new Map<string, WorkspaceProject>();

	const visitProjects = async (
		parentDir: string,
		projectPaths: string[],
		parentEntry: WorkspaceProject | null,
		ancestorIdentities: Set<string>,
		depth: number,
	): Promise<void> => {
		if (depth > MAX_WORKSPACE_DEPTH) return;
		const siblingsByIdentity = new Map<string, WorkspaceProject>();

		for (const rawRelPath of projectPaths) {
			const candidatePath = resolve(parentDir, rawRelPath);
			if (confined && !isWithin(rootReal, candidatePath)) continue;
			const id = byPath?.get(candidatePath) ?? slugifyProjectId(basename(candidatePath));
			const treePath = parentEntry?.treePath ? `${parentEntry.treePath}/${id}` : id;
			const parentAncestors = parentEntry
				? [...(parentEntry.ancestors ?? []), { id: parentEntry.id, name: parentEntry.name ?? parentEntry.id }]
				: undefined;
			const entry: WorkspaceProject = {
				id,
				path: candidatePath,
				relativePath: formatRelativePath(rootReal, candidatePath),
				treePath,
				...(parentEntry
					? {
							parentId: parentEntry.id,
							domainName: parentEntry.name ?? parentEntry.id,
							ancestors: parentAncestors,
						}
					: {}),
			};

			let realTarget: string;
			try {
				if (external) {
					if (parentEntry || !byPath?.has(candidatePath)) throw new Error("Invalid repository path.");
					const binding = sourceBinding(candidatePath);
					if (!binding) throw new Error("Missing external project binding.");
					entry.sourceRoot = binding.source;
					try {
						scanSource(candidatePath);
					} catch {
						entry.sourceUnavailable = true;
					}
				}
				realTarget = await realpath(candidatePath);
				if (confined && !isWithin(rootReal, realTarget)) continue;
				const targetStat = await stat(realTarget);
				if (!targetStat.isDirectory()) {
					entry.error = `Not a project directory: ${candidatePath}`;
					results.push(entry);
					parentEntry?.children?.push(id);
					continue;
				}
				entry.path = realTarget;
				entry.relativePath = formatRelativePath(rootReal, realTarget);
			} catch (error) {
				entry.error = error instanceof Error ? error.message : String(error);
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			const resolution = resolveDevKitDirectory(realTarget);
			const dataDir = resolution.devkitPath ?? realTarget;
			const identity = await directoryIdentity(dataDir);

			if (identity === rootIdentity || ancestorIdentities.has(identity)) {
				entry.error = `Workspace project cycle or storage overlap with "${identity === rootIdentity ? "." : (parentEntry?.id ?? "ancestor")}".`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			const duplicateSibling = siblingsByIdentity.get(identity);
			if (duplicateSibling) {
				duplicateSibling.error ??= `Same project data directory as "${id}".`;
				entry.error = `Same project data directory as "${duplicateSibling.id}".`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}
			siblingsByIdentity.set(identity, entry);

			// Deduplicate diamond mounts to the exact same physical project directory across branches.
			const existingMount = mountedAcrossBranches.get(identity);
			if (existingMount) {
				parentEntry?.children?.push(existingMount.id);
				continue;
			}

			const conflictingIdLocation = usedIds.get(id);
			if (conflictingIdLocation) {
				entry.error = `Duplicate project name "${id}" (already mounted at ${conflictingIdLocation}). Workspace project names must be unique.`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			entry.hasGroma = detectGromaBundle(realTarget);
			if (!resolution.configPath) {
				entry.error = `No DevKit project configuration at ${realTarget}.`;
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			let childConfig: Awaited<ReturnType<FileSystem["loadConfig"]>>;
			try {
				childConfig = await new FileSystem(realTarget).loadConfig({ useCache: false });
			} catch (error) {
				entry.error = error instanceof Error ? error.message : String(error);
				results.push(entry);
				parentEntry?.children?.push(id);
				continue;
			}

			if (childConfig?.projectName) {
				entry.name = childConfig.projectName;
				const normalizedName = childConfig.projectName.trim().toLowerCase();
				const conflictingNameLocation = normalizedName ? usedNames.get(normalizedName) : undefined;
				if (!external && conflictingNameLocation) {
					entry.error = `Duplicate project name "${childConfig.projectName}" (already used at ${conflictingNameLocation}). Workspace project names must be unique.`;
					results.push(entry);
					parentEntry?.children?.push(id);
					continue;
				}
				if (normalizedName) {
					usedNames.set(normalizedName, entry.relativePath ?? entry.path);
				}
			}

			usedIds.set(id, entry.relativePath ?? entry.path);
			entry.hasOwnRecords = detectOwnDevKitRecords(resolution.devkitPath);
			mountedAcrossBranches.set(identity, entry);
			results.push(entry);
			parentEntry?.children?.push(id);

			if (childConfig?.projects?.length) {
				entry.isSuperproject = true;
				entry.children = [];
				const nextAncestors = new Set(ancestorIdentities);
				nextAncestors.add(identity);
				await visitProjects(realTarget, childConfig.projects, entry, nextAncestors, depth + 1);
			}
		}
	};

	await visitProjects(rootReal, topLevelPaths, null, new Set([rootIdentity]), 1);
	return results;
}

/** Resolve all configured `projects` recursively from a workspace root or config file. */
export async function resolveSubprojectTree(rootOrConfigPath: string, confined = false): Promise<WorkspaceProject[]> {
	const rootDir = resolveSuperprojectRoot(rootOrConfigPath);
	const rootResolution = resolveDevKitDirectory(rootDir);
	if (!rootResolution.configPath) {
		throw new Error(`No DevKit configuration found at ${rootDir}.`);
	}
	const workspace = scopeWorkspace(rootDir) ?? rootDir;
	const snapshot = () =>
		externalWorkspace(workspace)
			? JSON.stringify([registry(workspace), readFileSync(resolveDevKitDirectory(workspace).configPath ?? "", "utf8")])
			: undefined;
	const before = snapshot();
	const rootConfig = await new FileSystem(workspace).loadConfig({ useCache: false });
	const entries = await resolveProjectTreeForPaths(workspace, rootConfig?.projects ?? [], confined);
	if (!before) return entries;
	const tree = await scopeTree(workspace, entries, workspace === rootDir ? undefined : rootDir);
	if (before !== snapshot()) throw new Error("Workspace changed during resolution.");
	return tree;
}

/** Keep configuration order and limit simultaneous project reads. */
export function mapWorkspaceProjects<T, R>(projects: readonly T[], read: (project: T) => Promise<R>): Promise<R[]> {
	return withRepositoryReads(async () => {
		const results: R[] = [];
		for (let first = 0; first < projects.length; first += 4) {
			// A failed owner must not release the caller's admission slot while siblings still read.
			const batch = await Promise.allSettled(projects.slice(first, first + 4).map(async (project) => read(project)));
			for (const result of batch) {
				if (result.status === "rejected") throw result.reason;
				results.push(result.value);
			}
		}
		return results;
	});
}

export async function readWorkspaceProjects(rootOrConfigPath: string): Promise<WorkspaceProject[]> {
	return await resolveSubprojectTree(rootOrConfigPath);
}

export async function workspaceRecordLocation(rootOrConfigPath: string): Promise<{
	root: string;
	recordsDirectory: string;
	projects: WorkspaceProject[];
}> {
	const root = resolveSuperprojectRoot(rootOrConfigPath);
	const resolution = resolveDevKitDirectory(root);
	const projects = await resolveSubprojectTree(root);
	return {
		root,
		recordsDirectory: resolution.devkitDir ?? DEFAULT_DIRECTORIES.DEVKIT,
		projects,
	};
}

export async function addConfiguredSubprojects(rootDir: string, rawPaths: string[]): Promise<string[]> {
	if (externalWorkspace(rootDir)) throw new Error("Use workspace register to add a checkout.");
	const fs = new FileSystem(rootDir);
	const existing = await fs.loadConfig({ useCache: false });
	const previousPaths = [...(existing?.projects ?? [])];
	const current = [...previousPaths];
	const seen = new Set(current.map((entry) => entry.replace(/^\.\//, "")));
	const newlyAddedCanonicals = new Set<string>();

	for (const raw of rawPaths) {
		const target = resolve(rootDir, raw);
		const targetStat = await stat(target).catch(() => null);
		if (!targetStat?.isDirectory()) {
			throw new Error(`Project directory not found: ${raw}`);
		}
		if (resolve(target) === resolve(rootDir)) {
			throw new Error("Cannot mount the current workspace into itself.");
		}
		const rel = formatRelativePath(rootDir, target);
		const canonical = rel.replace(/^\.\//, "");
		if (!seen.has(canonical)) {
			seen.add(canonical);
			newlyAddedCanonicals.add(canonical);
			current.push(rel);
		}
	}

	const baselineErrors = new Set(
		(await resolveProjectTreeForPaths(rootDir, previousPaths))
			.filter((entry) => Boolean(entry.error))
			.map((entry) => `${entry.relativePath}:${entry.error}`),
	);
	const preview = await resolveProjectTreeForPaths(rootDir, current);
	for (const item of preview) {
		if (!item.error) continue;
		const sig = `${item.relativePath}:${item.error}`;
		if (baselineErrors.has(sig)) continue;
		if (item.error.startsWith("Duplicate project name") || item.error.startsWith("Same project data directory")) {
			throw new Error(`Cannot add project "${item.relativePath ?? item.id}": ${item.error}`);
		}
		const relCanonical = (item.relativePath ?? "").replace(/^\.\//, "");
		if (newlyAddedCanonicals.has(relCanonical) && item.error.includes("cycle or storage overlap")) {
			throw new Error(`Cannot add project "${item.relativePath ?? item.id}": ${item.error}`);
		}
	}

	await fs.saveConfig({
		...(existing ?? {
			projectName: basename(rootDir),
			statuses: [...DEFAULT_STATUSES],
			labels: [],
			dateFormat: "yyyy-mm-dd",
		}),
		projects: current,
	});
	return current;
}

export function normalizeSubprojectSelector(selector: string): string {
	const trimmed = selector.trim().replace(/\\/g, "/");
	return trimmed.replace(/\/+$/g, "").replace(/^\.\//, "");
}

export async function removeConfiguredSubproject(rootDir: string, selector: string): Promise<string[]> {
	if (externalWorkspace(rootDir)) throw new Error("Use workspace detach with a project key.");
	const fs = new FileSystem(rootDir);
	const existing = await fs.loadConfig({ useCache: false });
	if (!existing?.projects?.length) {
		throw new Error("No projects are configured in this workspace.");
	}
	const normalizedSelector = normalizeSubprojectSelector(selector);
	const next = existing.projects.filter((entry) => {
		const canonical = entry.replace(/^\.\//, "");
		return (
			canonical !== normalizedSelector && slugifyProjectId(basename(canonical)) !== normalizedSelector.toLowerCase()
		);
	});
	if (next.length === existing.projects.length) {
		throw new Error(`Project "${selector}" is not configured in ${fs.configFilePath}.`);
	}
	await fs.saveConfig({ ...existing, projects: next.length > 0 ? next : undefined });
	return next;
}
