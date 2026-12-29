import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const workspaceMarker = ".devkit-workspace.json";
export const sourceMarker = ".devkit-source.json";

export function inside(parent: string, child: string) {
	const path = relative(parent, child);
	return !isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep);
}

export function directory(path: string) {
	const canonical = realpathSync.native(path);
	if (relative(resolve(path), canonical) || !statSync(canonical).isDirectory())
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

function marker(root: string, file: string) {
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

export function sourceBinding(data: string) {
	if (basename(dirname(data)) !== "projects") return;
	const workspace = dirname(dirname(data));
	if (!externalWorkspace(workspace)) return;
	const id = basename(data);
	const binding = marker(directory(data), sourceMarker);
	if (
		!binding ||
		binding.id !== id ||
		typeof binding.source !== "string" ||
		!isAbsolute(binding.source) ||
		inside(workspace, binding.source) ||
		inside(binding.source, workspace)
	)
		throw new Error(`Invalid source binding for ${id}`);
	return { id, workspace, source: binding.source as string, identity: String(binding.identity) };
}

export function directoryIdentity(path: string) {
	const info = statSync(directory(path), { bigint: true });
	return `${info.dev}:${info.ino}`;
}

/** A missing checkout must never turn the data directory into a scanner target. */
export function scanSource(data: string) {
	const binding = sourceBinding(data);
	if (!binding) return data;
	try {
		if (directoryIdentity(binding.source) === binding.identity) {
			const git = lstatSync(join(binding.source, ".git"), { throwIfNoEntry: false });
			if (git?.isDirectory() || git?.isFile()) return binding.source;
		}
	} catch {}
	throw new Error(`Source unavailable or replaced. Run devkit workspace relocate ${binding.id} <repository>.`);
}
