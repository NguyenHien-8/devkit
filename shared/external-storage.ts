import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const workspaceMarker = ".devkit-workspace.json";
export const sourceMarker = ".devkit-source.json";

export function inside(parent: string, child: string) {
	const path = relative(parent, child);
	return !isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep);
}

// Windows may expand an 8.3 name in TEMP or the working directory. Check each
// differing ancestor with lstat so a junction cannot pass via its target's identity.
function isWindowsDirectoryAlias(path: string, canonical: string) {
	if (process.platform !== "win32") return false;
	let candidate = path;
	let target = canonical;
	while (relative(candidate, target)) {
		if (candidate === dirname(candidate) || target === dirname(target)) return false;
		const entry = lstatSync(candidate, { bigint: true });
		const physical = lstatSync(target, { bigint: true });
		if (!entry.isDirectory() || entry.isSymbolicLink() || entry.dev !== physical.dev || entry.ino !== physical.ino)
			return false;
		candidate = dirname(candidate);
		target = dirname(target);
	}
	return true;
}

export function directory(path: string) {
	const canonical = realpathSync.native(path);
	const absolute = resolve(path);
	if (
		!statSync(canonical).isDirectory() ||
		(relative(absolute, canonical) && !isWindowsDirectoryAlias(absolute, canonical))
	)
		throw new Error(`Use a physical directory without links: ${path}`);
	return canonical;
}

export function assertOutsideGit(root: string) {
	for (let path = root; ; path = dirname(path)) {
		if (lstatSync(join(path, ".git"), { throwIfNoEntry: false }))
			throw new Error("Choose storage outside all Git repositories.");
		if (path === dirname(path)) break;
	}
}

export function marker(root: string, file: string) {
	const path = join(root, file);
	const info = lstatSync(path, { throwIfNoEntry: false });
	if (!info) return;
	if (!info.isFile() || info.nlink !== 1) throw new Error(`Unsafe storage marker: ${path}`);
	const value = JSON.parse(readFileSync(path, "utf8"));
	if (value?.version !== 1 && !(file === workspaceMarker && value?.version === 2))
		throw new Error(`Unknown storage format: ${path}`);
	return value;
}

export function externalWorkspace(path: string) {
	if (!marker(path, workspaceMarker)) return false;
	assertOutsideGit(directory(path));
	return true;
}

export const layoutJournal = ".devkit-layout.pending";
export interface Group {
	id: string;
	kind: "organization" | "project";
	members: string[];
	generation?: string;
}
export interface Registry {
	version: 1 | 2;
	id?: string;
	groups: Group[];
	repositories?: string[];
	legacyPins?: Record<string, string>;
}
export function ownerPath(root: string, id: string, data = registry(root)): string {
	if (!validKey(id)) throw new Error("Invalid owner key.");
	const group = data.groups.find((g) => g.id === id);
	if (data.version === 1) return join(root, group ? "scopes" : "projects", id);
	const parent = data.groups.find((g) => g.members.includes(id));
	return join(parent ? ownerPath(root, parent.id, data) : root, group ? id : "repo-" + id);
}
export const ownerRelative = (root: string, id: string, data = registry(root)) =>
	"./" +
	relative(root, ownerPath(root, id, data))
		.split(sep)
		.join("/");
function validKey(id: unknown): id is string {
	return typeof id === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(id);
}
export function validateRegistry(data: Registry) {
	if (
		!data ||
		![1, 2].includes(data.version) ||
		(data.id !== undefined && typeof data.id !== "string") ||
		!Array.isArray(data.groups)
	)
		throw new Error("Invalid workspace marker.");
	if (data.version === 1 && (data.repositories !== undefined || data.legacyPins !== undefined))
		throw new Error("Invalid flat registry.");
	const groups = new Map<string, Group>();
	const repos = new Set<string>();
	if (data.version === 2) {
		if (!data.id || !Array.isArray(data.repositories)) throw new Error("Invalid workspace registry.");
		for (const id of data.repositories) {
			if (!validKey(id) || repos.has(id)) throw new Error("Invalid repository key.");
			repos.add(id);
		}
	}
	for (const g of data.groups) {
		if (
			!g ||
			!["organization", "project"].includes(g.kind) ||
			!validKey(g.id) ||
			groups.has(g.id) ||
			repos.has(g.id) ||
			!Array.isArray(g.members) ||
			!g.members.length ||
			(g.generation !== undefined && typeof g.generation !== "string") ||
			(data.version === 2 && !g.id.startsWith(g.kind === "project" ? "project-" : "org-"))
		)
			throw new Error("Invalid scope registration.");
		groups.set(g.id, g);
	}
	const children = new Set<string>();
	for (const g of groups.values())
		for (const id of g.members) {
			if (
				!validKey(id) ||
				children.has(id) ||
				(g.kind === "organization"
					? groups.get(id)?.kind !== "project"
					: groups.has(id) || (data.version === 2 && !repos.has(id)))
			)
				throw new Error("Invalid or ambiguous membership.");
			children.add(id);
		}
	return data;
}
export function registry(root: string): Registry {
	if (lstatSync(join(root, layoutJournal), { throwIfNoEntry: false }))
		throw new Error("Workspace transaction pending. Run workspace recover-layout.");
	const data = marker(root, workspaceMarker);
	return validateRegistry({ ...data, groups: data?.groups ?? [] });
}
export function repositoryIds(root: string, data = registry(root)): string[] {
	if (data.version === 2 && data.repositories) return data.repositories;
	const folder = join(root, "projects");
	if (!lstatSync(folder, { throwIfNoEntry: false })) return [];
	const ids = readdirSync(directory(folder)).sort();
	for (const id of ids) {
		if (!validKey(id)) throw new Error("Unexpected flat repository entry.");
		directory(join(folder, id));
	}
	return ids;
}
function storageOwner(input: string, folder: "scopes" | "projects") {
	let data = input;
	if (process.platform === "win32" && /[~A-Z]/.test(basename(data)) && lstatSync(data, { throwIfNoEntry: false }))
		data = directory(data);
	const leaf = basename(data);
	const legacy = basename(dirname(data)) === folder;
	const pending = leaf.startsWith(".pending-");
	const repo = folder === "projects";
	const prefixed = repo ? leaf.startsWith("repo-") : /^(org|project)-/.test(leaf);
	if (!legacy && !pending && !prefixed) return;
	for (let root = dirname(data), level = 0; level < 3; level++, root = dirname(root)) {
		if (!externalWorkspace(root)) continue;
		const reg = registry(root);
		if (pending && repo && marker(data, sourceMarker)) return root;
		if (pending) return;
		if (reg.version === 1) {
			if (!legacy || level !== 1) return;
			directory(data);
			return root;
		}
		if (!prefixed) return;
		const id = repo ? leaf.slice(5) : leaf;
		if (
			!(repo ? reg.repositories?.includes(id) : reg.groups.some((g) => g.id === id)) ||
			relative(ownerPath(root, id, reg), data)
		)
			throw new Error("Unknown or moved workspace owner.");
		directory(data);
		return root;
	}
}
/** Aggregate data roots have no checkout and cannot acquire local Git semantics. */
export function scopeWorkspace(data: string) {
	return storageOwner(data, "scopes");
}

export function externalAggregate(data: string) {
	return externalWorkspace(data) || Boolean(scopeWorkspace(data));
}

export function sourceBinding(input: string) {
	let data = input;
	if (
		process.platform === "win32" &&
		/[~A-Z]/.test(basename(data)) &&
		lstatSync(join(data, sourceMarker), { throwIfNoEntry: false })
	)
		data = directory(data);
	const workspace = storageOwner(data, "projects");
	if (!workspace) {
		if (lstatSync(join(data, sourceMarker), { throwIfNoEntry: false }))
			throw new Error("Unregistered external source binding.");
		return;
	}
	const id =
		registry(workspace).version === 2 && basename(data).startsWith("repo-") ? basename(data).slice(5) : basename(data);
	const binding = marker(data, sourceMarker);
	if (
		!binding ||
		binding.id !== id ||
		typeof binding.identity !== "string" ||
		!/^\d+:\d+$/.test(binding.identity) ||
		(binding.generation !== undefined && typeof binding.generation !== "string") ||
		(binding.gitIdentity !== undefined && typeof binding.gitIdentity !== "string") ||
		typeof binding.source !== "string" ||
		!isAbsolute(binding.source) ||
		inside(workspace, binding.source) ||
		inside(binding.source, workspace)
	)
		throw new Error(`Invalid source binding for ${id}`);
	return {
		id,
		workspace,
		source: binding.source as string,
		identity: String(binding.identity),
		gitIdentity: binding.gitIdentity as string | undefined,
		generation: binding.generation as string | undefined,
	};
}

export function directoryIdentity(path: string) {
	const info = statSync(directory(path), { bigint: true });
	return `${info.dev}:${info.ino}`;
}

export function checkoutIdentity(source: string) {
	const path = join(directory(source), ".git");
	const info = lstatSync(path, { bigint: true });
	if (!info.isDirectory() && !info.isFile()) throw new Error("Invalid Git metadata.");
	return [
		String(info.dev),
		String(info.ino),
		info.isFile() ? createHash("sha256").update(readFileSync(path)).digest("hex") : "",
	].join(":");
}

/** A missing checkout must never turn the data directory into a scanner target. */
export function scanSource(data: string) {
	const binding = sourceBinding(data);
	if (!binding) return data;
	try {
		if (
			directoryIdentity(binding.source) === binding.identity &&
			(!binding.gitIdentity || checkoutIdentity(binding.source) === binding.gitIdentity)
		) {
			const git = lstatSync(join(binding.source, ".git"), { throwIfNoEntry: false });
			if (git?.isDirectory() || git?.isFile()) return binding.source;
		}
	} catch {}
	throw new Error(`Source unavailable or replaced. Run devkit workspace relocate ${binding.id} <repository>.`);
}
