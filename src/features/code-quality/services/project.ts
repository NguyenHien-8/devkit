import { existsSync } from "node:fs";
import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep, win32 } from "node:path";
import { directory } from "../../../../shared/external-storage.ts";
import type { Core } from "../../../app/devkit.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { isWithin } from "../../../shared/path-within.ts";
import { validateProfiles } from "../domain/policy.ts";
import { capabilities, type Policy, type Project } from "../domain/provider.ts";
import { qualitySource } from "./scope.ts";

function safeRelative(path: string) {
	return (
		path === "." ||
		(path.length > 0 &&
			!win32.isAbsolute(path) &&
			!/[\\:\0\r\n]/.test(path) &&
			path.split("/").every((part) => part && part !== ".." && part !== "."))
	);
}
export function readPolicy(value: unknown): Policy {
	const invalid = () => {
		throw new Error("Invalid quality.json. Check provider IDs, paths and source rules.");
	};
	if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
	for (const [key, items] of Object.entries(value)) {
		if (key === "profiles" || key === "policies" || key === "coverageGates") continue;
		if (key === "include" || key === "exclude") {
			if (
				!Array.isArray(items) ||
				!items.length ||
				items.some((v) => typeof v !== "string" || !safeRelative(v) || v.startsWith("!"))
			)
				return invalid();
			continue;
		}
		if (
			!["providers", "modules", "languages"].includes(key) ||
			!items ||
			typeof items !== "object" ||
			Array.isArray(items)
		)
			return invalid();
		for (const [k, v] of Object.entries(items)) {
			if (
				typeof v !== "string" ||
				!/^[a-zA-Z0-9][\w+#.-]*$/.test(v) ||
				(key === "providers" ? !capabilities.some((c) => c === k) : !safeRelative(k))
			)
				return invalid();
		}
	}
	validateProfiles(value);
	return value;
}
export async function projectContext(core: Core, packageRoot = "."): Promise<Project> {
	const { root: source, project } = await qualitySource(core);
	if (!safeRelative(packageRoot)) throw new Error("Use a relative package root inside the selected project.");
	const root = directory(resolve(source, packageRoot));
	if (relative(resolve(source, packageRoot), root) || (source !== root && !isWithin(source, root)))
		throw new Error("Unsafe package root.");
	await assertOwner(source, root);
	const path = join(core.fs.devkitDir, "quality.json");
	let policy: Policy = {};
	if (existsSync(path)) {
		const stat = await lstat(path);
		if (!stat.isFile() || stat.nlink !== 1 || stat.size > 65536 || relative(path, await realpath(path)))
			throw new Error("Unsafe or oversized quality.json.");
		policy = readPolicy(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readFile(path))));
	}
	return { core, root, source, project, policy };
}
// A package can narrow a repository grant, never cross into another checkout.
export async function assertOwner(source: string, folder: string) {
	if (folder === source) return;
	if (!isWithin(source, folder)) throw new Error("Outside the selected repository.");
	let parent = source;
	for (const part of relative(source, folder).split(sep)) {
		parent = join(parent, part);
		if (
			(await lstat(parent)).isSymbolicLink() ||
			[".git", ".devkit-source.json", ".devkit-workspace.json"].some((f) => existsSync(join(parent, f))) ||
			resolveDevKitDirectory(parent).configPath
		)
			throw new Error("Select the repository owner directly.");
	}
}
export async function scopedFile({ core, root }: Project, file: string) {
	if (file.split(/[\\/]/).includes("..")) throw new Error("Expected a direct project path.");
	const { filePath } = await core.fs.resolveProjectFile(isAbsolute(file) ? file : root + sep + file);
	if (!isWithin(root, filePath)) throw new Error("Expected a file in the selected package.");
	await assertOwner(root, dirname(filePath));
	return filePath;
}
