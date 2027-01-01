import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { $ } from "bun";
import { externalWorkspace, ownerRelative, scopeWorkspace, sourceBinding } from "../../../shared/external-storage.ts";
import { resolveDevKitDirectory } from "./devkit-directory.ts";
import { FileSystem } from "./operations.ts";
import { registry } from "./scope-registry.ts";

/** A retained directory is not an active registry grant. */
export async function assertActiveDataRoot(root: string) {
	const binding = sourceBinding(root);
	if (binding) {
		const parent = await new FileSystem(binding.workspace).loadConfig({ useCache: false });
		if (!parent?.projects?.includes(ownerRelative(binding.workspace, binding.id)))
			throw new Error("Detached repository.");
	}
	const workspace = scopeWorkspace(root);
	if (workspace && !registry(workspace).groups.some((group) => group.id === basename(root)))
		throw new Error("Unknown workspace scope.");
}

export const DEVKIT_FORCE_PROJECT_ROOT_ENV = "DEVKIT_FORCE_PROJECT_ROOT";

export type DevKitContext = { kind: "project"; root: string } | { kind: "workspace"; root: string; file: string };

/** A project or workspace owns its descendants; projects configured in config.yml enter workspace mode. */
async function devkitContextAt(directory: string): Promise<DevKitContext | null> {
	const resolution = resolveDevKitDirectory(directory);
	if (resolution.configPath) {
		await assertActiveDataRoot(directory);
		const config = await new FileSystem(directory).loadConfig({ useCache: false });
		if (
			(config?.projects?.length || externalWorkspace(directory) || scopeWorkspace(directory)) &&
			process.env[DEVKIT_FORCE_PROJECT_ROOT_ENV] !== "1"
		) {
			return { kind: "workspace", root: directory, file: resolution.configPath };
		}
		return { kind: "project", root: directory };
	}
	return null;
}

export async function findDevKitContext(startDir: string): Promise<DevKitContext | null> {
	const home = resolve(homedir());
	let current = resolve(startDir);
	while (true) {
		const context = await devkitContextAt(current);
		if (context) return context;
		// Stop at an uninitialized Git repository or submodule boundary so foreign repos never leak into parent superprojects.
		if (existsSync(join(current, ".git"))) return null;
		const parent = dirname(current);
		if (current === parent || parent === home) break;
		current = parent;
	}

	if (process.env.GIT_WORK_TREE) {
		const result = await $`git rev-parse --show-toplevel`.cwd(startDir).quiet().nothrow();
		const root = result.stdout.toString().trim();
		if (result.exitCode === 0 && root) return devkitContextAt(root);
	}
	return null;
}

export async function findDevKitRoot(startDir: string): Promise<string | null> {
	const context = await findDevKitContext(startDir);
	return context?.kind === "project" ? context.root : null;
}
