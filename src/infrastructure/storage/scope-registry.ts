import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
	directoryIdentity,
	ownerRelative,
	registry,
	scopeWorkspace,
	sourceBinding,
} from "../../../shared/external-storage.ts";
import { assertActiveLocksHeld, ownsFileLock, withFileLock, withOrderedLocks } from "../../../shared/file-lock.ts";
import { resolveDevKitDirectory } from "./devkit-directory.ts";
import { parseConfig } from "./parse-config.ts";
import { decodeUtf8 } from "./utf8.ts";
/** A container can survive a replacement of its actual records directory. */
export function scopeIdentity(root: string) {
	const { devkitPath } = resolveDevKitDirectory(root);
	return [
		directoryIdentity(root),
		devkitPath,
		devkitPath && existsSync(devkitPath) ? directoryIdentity(devkitPath) : null,
	];
}
export { type Group, type Registry, registry } from "../../../shared/external-storage.ts";
export function withScopeLocks<T>(
	root: string,
	keys: string[],
	action: () => Promise<T>,
	signal?: AbortSignal,
	onCompromised?: (error: Error) => void,
) {
	if (keys.some((id) => id !== "." && !/^[a-z][a-z0-9-]*$/.test(id))) throw new Error("Invalid scope key.");
	return withOrderedLocks(
		[...new Set(keys)].sort(),
		(key, next) => {
			const file = join(root, `.scope-${key}.lock`);
			if (ownsFileLock(file)) {
				assertActiveLocksHeld();
				return next();
			}
			return withFileLock(file, { retries: 100, signal, onCompromised }, next);
		},
		action,
	);
}

/** Pin a mounted owner across the interval from selection through record locking. */
export function pinOwner(path: string, central = false) {
	const binding = sourceBinding(path);
	const root = central ? path : (binding?.workspace ?? scopeWorkspace(path));
	const id = central ? "." : (binding?.id ?? basename(path));
	if (!root || id.startsWith(".pending-")) return;
	const snapshot = (data: ReturnType<typeof registry>) => {
		const group = data.groups.find((g) => g.id === id);
		const parent = data.groups.find((g) => g.members.includes(id));
		const ancestor = parent && data.groups.find((g) => g.members.includes(parent.id));
		return JSON.stringify([
			directoryIdentity(root),
			data.id,
			directoryIdentity(path),
			sourceBinding(path),
			group?.generation,
			parent?.id,
			parent?.generation,
			ancestor?.id,
			ancestor?.generation,
		]);
	};
	const initial = registry(root);
	const stamp = snapshot(initial);
	return {
		root,
		id,
		stamp,
		check() {
			const data = registry(root);
			if (data.version !== initial.version || snapshot(data) !== stamp)
				throw new Error("Scope changed. Reopen this project.");
			if (binding) {
				const config = resolveDevKitDirectory(root).configPath;
				if (
					!config ||
					!parseConfig(root, config, decodeUtf8(readFileSync(config))).projects?.includes(ownerRelative(root, id, data))
				)
					throw new Error("Detached repository.");
			} else if (!central && !data.groups.some((g) => g.id === id)) throw new Error("Unknown workspace scope.");
		},
	};
}
