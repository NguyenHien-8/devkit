import { openWorkspaceRecords } from "../../features/workspaces/services/workspace-records.ts";
import { findDevKitContext } from "../../infrastructure/storage/find-devkit-root.ts";
import { resolveRuntimeCwd } from "../../infrastructure/system/runtime-cwd.ts";
import { Core } from "../index.ts";

/**
 * Resolves the working directory commands operate on, honouring --cwd and DEVKIT_CWD.
 * Exits with the resolution error message when the override points at an invalid directory.
 */
export async function requireRuntimeCwd(): Promise<string> {
	try {
		const runtimeCwd = await resolveRuntimeCwd();
		return runtimeCwd.cwd;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(message);
		process.exit(1);
	}
}

export const PROJECT_SELECTION_REQUIRED =
	"Choose a project with --project <project> (or --project . for this workspace root). Run devkit workspace list to see available projects.";

/**
 * Resolves the DevKit project root from the current working directory.
 * Walks up the directory tree to find a DevKit configuration, with git root fallback.
 * Exits with error message if no DevKit project is found.
 */
export async function requireProjectRoot(): Promise<string> {
	const context = await findDevKitContext(await requireRuntimeCwd());
	if (context?.kind === "project") return context.root;
	console.error(
		context?.kind === "workspace"
			? PROJECT_SELECTION_REQUIRED
			: "No DevKit project found. Run `devkit init` to initialize.",
	);
	process.exit(1);
}

/**
 * Opens the project whose documents, decisions or milestones a command changes: the one `--project` names, otherwise
 * the project or workspace around the current folder. At a workspace root these are the workspace's own records.
 */
export async function openSelectedRecords(): Promise<Core> {
	const context = await findDevKitContext(await requireRuntimeCwd());
	if (context?.kind === "workspace") {
		// The project that `--project` names can have projects of its own. The names in its links still come from the
		// workspace where the command runs: `.::doc-1` is the shared document there, not the project's own doc-1.
		return new Core(context.root, { workspaceRoot: process.env.DEVKIT_SUPERPROJECT_ROOT ?? context.root });
	}
	if (process.env.DEVKIT_SUPERPROJECT_ROOT && process.env.DEVKIT_ACTIVE_SUBPROJECT === ".") {
		return await openWorkspaceRecords(process.env.DEVKIT_SUPERPROJECT_ROOT);
	}
	return new Core(await requireProjectRoot());
}

export async function requireProjectOrSuperprojectRoot(): Promise<string> {
	const context = await findDevKitContext(await requireRuntimeCwd());
	if (context) return context.root;
	console.error("No DevKit project found. Run `devkit init` to initialize.");
	process.exit(1);
}
