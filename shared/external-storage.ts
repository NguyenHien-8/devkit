import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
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
	if (value?.version !== 1) throw new Error(`Unknown storage format: ${path}`);
	return value;
}

export function externalWorkspace(path: string) {
	if (!marker(path, workspaceMarker)) return false;
	assertOutsideGit(directory(path));
	return true;
}

function storageOwner(data: string, folder: "scopes" | "projects") {
	if (basename(dirname(data)) !== folder) return;
	const root = dirname(dirname(data));
	if (!externalWorkspace(root)) return;
	directory(data);
	return root;
}

/** Aggregate data roots have no checkout and cannot acquire local Git semantics. */
export function scopeWorkspace(data: string) {
	return storageOwner(data, "scopes");
}

export function sourceBinding(data: string) {
	const workspace = storageOwner(data, "projects");
	if (!workspace) return;
	const id = basename(data);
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
