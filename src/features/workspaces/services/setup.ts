import { readdir } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
	assertOutsideGit,
	directory,
	externalWorkspace,
	inside,
	sourceBinding,
	workspaceMarker,
} from "../../../../shared/external-storage.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { FileSystem } from "../../../infrastructure/storage/operations.ts";
import { registry, scopeIdentity } from "../../../infrastructure/storage/scope-registry.ts";
import { exists } from "../../../infrastructure/storage/storage-transfer.ts";
import { readWorkspaceProjects, type WorkspaceProject } from "../../../infrastructure/storage/workspace.ts";
import { assertRevision, getRevision } from "../../../shared/revision.ts";
import {
	changeRegistration,
	createExternal,
	createGroup,
	moveMember,
	registerProject,
	renameScope,
	repository,
	type Selection,
	setupProject,
} from "./external.ts";

export interface SetupAccess {
	sources: string;
	storage: string;
	/** Only a direct launch trusts the existing registry outside a source grant. */
	launchRoot?: string;
}
export interface SetupInput {
	mode: "create" | "open" | "local" | "checkout";
	folder: string;
	name: string;
	projects: Selection[];
	consent: boolean;
	action?: "register" | "detach" | "relocate" | "restore" | "import" | "project" | "organization" | "rename" | "move";
	revision?: string;
	members?: string[];
	parent?: string;
	key?: string;
}

function checkSource(access: SetupAccess, source: string) {
	const parent = directory(access.sources);
	if (typeof source !== "string" || !inside(parent, source))
		throw new Error("Repository is outside the authorized source directory.");
	// Match the discovery boundary without walking unrelated repositories.
	let current = parent;
	for (const part of resolve(source).slice(parent.length).split(/[\\/]/).filter(Boolean)) {
		if (
			part.toLowerCase() === "node_modules" ||
			part.toLowerCase() === ".git" ||
			exists(join(current, ".git")) ||
			exists(join(current, workspaceMarker))
		)
			throw new Error("Select a repository within the authorized source directory.");
		current = join(current, part);
	}
	return directory(source);
}

/** Check the current registry on every mount, including changes made by another client. */
export async function authorizedProjects(access: SetupAccess, root: string) {
	const projects = await readWorkspaceProjects(root);
	if (root === access.launchRoot) return projects;
	const external = externalWorkspace(root);
	for (const project of projects) {
		const source = external ? project.sourceRoot : project.path;
		if (source && !inside(access.sources, source))
			throw new Error("Workspace has a checkout outside the selected sources. Use a common source parent.");
		if (external && !inside(join(root, project.kind === "repository" ? "projects" : "scopes"), project.path))
			throw new Error("Workspace project is outside its storage directory.");
	}
	return projects;
}

async function detachedProjects(root: string, members: WorkspaceProject[]) {
	const parent = directory(join(root, "projects"));
	const { groups } = registry(root);
	const active = new Set(members.map((member) => member.id));
	const detached: WorkspaceProject[] = [];
	for (const id of await readdir(parent)) {
		if (active.has(id) || !/^[a-z][a-z0-9-]*$/.test(id)) continue;
		const path = join(parent, id);
		try {
			const binding = sourceBinding(path);
			const config = await new FileSystem(path).loadConfig();
			if (!binding || !config) throw new Error("Invalid stored repository.");
			const parentId = groups.find((g) => g.members.includes(id))?.id;
			detached.push({ id, path, parentId, kind: "repository", name: config.projectName, sourceRoot: binding.source });
		} catch (error) {
			detached.push({ id, path, kind: "repository", error: String(error) });
		}
	}
	return detached;
}

function managementRevision(root: string, name: string, members: WorkspaceProject[], detached: WorkspaceProject[]) {
	return getRevision(
		JSON.stringify([
			scopeIdentity(root),
			name,
			registry(root),
			...[...members, ...detached].map((m) => [
				m.id,
				m.name,
				m.error,
				m.sourceUnavailable,
				members.includes(m),
				m.error ? null : scopeIdentity(m.path),
				m.kind === "repository" && !m.error ? sourceBinding(m.path) : null,
			]),
		]),
	);
}
/** Enumerate workspace markers only. Source discovery is a separate user action. */
export async function managementOptions(access: SetupAccess, root?: string) {
	let problem: string | undefined;
	const storage = directory(access.storage);
	const workspaces: string[] = [];
	let fixed = false;
	let canCreate = false;
	try {
		fixed = externalWorkspace(storage);
		assertOutsideGit(storage);
		canCreate = !fixed;
	} catch (error) {
		if (exists(join(storage, workspaceMarker))) problem = String(error);
	}
	if (fixed && root !== storage) workspaces.push(".");
	if (canCreate) {
		for (const entry of await readdir(storage, { withFileTypes: true })) {
			if (
				entry.isDirectory() &&
				!entry.isSymbolicLink() &&
				!entry.name.startsWith(".") &&
				exists(join(storage, entry.name, workspaceMarker))
			)
				workspaces.push(entry.name);
		}
	}
	let revision: string | undefined;
	let external = false;
	let members: WorkspaceProject[] = [];
	let detached: WorkspaceProject[] = [];
	let name: string | undefined;
	let workspace = false;
	try {
		if (root && !problem) {
			external = externalWorkspace(root);
			const config = await new FileSystem(root).loadConfig({ useCache: false });
			if (!config && (external || resolveDevKitDirectory(root).rootConfigExists))
				throw new Error("Cannot read the existing configuration in " + root);
			name = config?.projectName;
			workspace = external || !!config?.projects?.length;
			if (workspace) members = await authorizedProjects(access, root);
			if (external && config) {
				detached = await detachedProjects(root, members);
				revision = managementRevision(root, config.projectName, members, detached);
			}
		}
	} catch (error) {
		problem = String(error);
	}
	return {
		canCreate,
		revision,
		canDiscover: access.sources !== storage || (!fixed && !(root === storage && exists(join(storage, ".git")))),
		sources: access.sources,
		storage,
		workspaces: workspaces.sort(),
		root,
		name,
		workspace,
		external,
		folder: external && root ? (fixed ? "." : basename(root)) : "",
		fixed,
		members,
		detached:
			root === access.launchRoot
				? detached
				: detached.filter((m) => m.sourceRoot && inside(access.sources, m.sourceRoot)),
		problem,
	};
}

function workspacePath(storage: string, folder: string) {
	if (folder === "." && externalWorkspace(storage)) return storage;
	if (
		typeof folder !== "string" ||
		!folder ||
		folder.startsWith(".") ||
		/[\\/:]/.test(folder) ||
		externalWorkspace(storage)
	)
		throw new Error("Select an available workspace.");
	const root = directory(join(storage, folder));
	if (dirname(root) !== storage || !externalWorkspace(root)) throw new Error("Select an available workspace.");
	return root;
}

export async function configureWorkspace(access: SetupAccess, input: SetupInput) {
	const storage = directory(access.storage);
	if (
		!input ||
		(input.action && input.mode !== "open") ||
		!["open", "local", "create", "checkout"].includes(input.mode)
	)
		throw new Error("Choose a storage mode.");
	if (input.mode === "open") {
		const root = workspacePath(storage, input.folder);
		if (!input.action) {
			await authorizedProjects(access, root);
			return root;
		}
		const expected = input.revision;
		if (typeof expected !== "string" || !/^[a-f0-9]{12}$/.test(expected))
			throw new Error("Invalid workspace revision. Refresh the workspace.");
		const members = await authorizedProjects(access, root);
		const guard = async () => {
			if (workspacePath(directory(access.storage), input.folder) !== root) throw new Error("Workspace changed.");
			const config = await new FileSystem(root).loadConfig({ useCache: false });
			if (!config) throw new Error("Missing workspace configuration.");
			const current = await authorizedProjects(access, root);
			assertRevision(
				"Workspace",
				managementRevision(root, config.projectName, current, await detachedProjects(root, current)),
				expected,
			);
		};
		await manageProject(root, input, access, members, guard);
		return root;
	}
	if (!Array.isArray(input.projects)) throw new Error("Select a repository.");
	if (input.mode === "create") {
		if (
			externalWorkspace(storage) ||
			typeof input.folder !== "string" ||
			!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(input.folder)
		)
			throw new Error("Use a new folder under the storage parent.");
		const target = join(storage, input.folder);
		await createExternal(
			target,
			input.name,
			input.projects.map((p) => selectedProject(access, p)),
		);
		return target;
	}
	const selection = input.projects[0];
	if (!selection || input.projects.length !== 1) throw new Error("Choose one project.");
	if (input.mode === "checkout") {
		const root = await repository(checkSource(access, selection.source));
		const config = await new FileSystem(root).loadConfig();
		if (config?.projects?.length) await authorizedProjects(access, root);
		return root;
	}
	const project = selectedProject(access, selection);
	if (input.consent !== true) throw new Error("Confirm writing to one selected repository.");
	const path = await repository(project.source);
	if (resolveDevKitDirectory(path).configPath)
		throw new Error("Project already configured. Open the existing project.");
	for (const name of [
		"devkit",
		".devkit",
		"devkit.config.yml",
		"devkit.config.yaml",
		...(project.architecture ? ["groma", ".groma", "docs/architecture/groma"] : []),
	]) {
		if (exists(join(path, name)))
			throw new Error("Existing " + name + " directory or file. Review local setup before writing.");
	}
	await setupProject(path, project, false);
	return path;
}

function selectedProject(access: SetupAccess, { source, name, prefix, architecture }: Selection) {
	return {
		source: checkSource(access, source),
		name: name?.trim() || basename(source),
		prefix: prefix?.trim(),
		architecture: architecture === true,
	};
}

async function manageProject(
	root: string,
	input: SetupInput,
	access: SetupAccess,
	entries: WorkspaceProject[],
	guard: () => Promise<void>,
) {
	const { action, key } = input;
	const selected = entries.find((m) => m.id === key);
	if (action === "project" || action === "organization" || action === "rename" || action === "move") {
		if (input.consent !== true) throw new Error("Confirm the current workspace revision.");
		if (action === "project" || action === "organization") {
			if (!Array.isArray(input.members) || typeof input.name !== "string")
				throw new Error("Select members and enter a name.");
			return createGroup(root, action, input.name, input.members, guard);
		}
		if (!selected || selected.error || !key) throw new Error("Unknown scope.");
		if (action === "rename" && typeof input.name === "string") return renameScope(root, key, input.name, guard);
		if (action === "move" && typeof input.parent === "string") return moveMember(root, key, input.parent, guard);
		throw new Error("Choose a valid change.");
	}
	if (action === "detach" || action === "restore" || action === "relocate") {
		if (!key || input.consent !== true || !/^[a-z][a-z0-9-]*$/.test(key))
			throw new Error("Confirm the selected project change.");
		if (action === "restore") {
			const binding = sourceBinding(join(root, "projects", key));
			if (!binding || (root !== access.launchRoot && !inside(access.sources, binding.source)))
				throw new Error("Project is outside the authorized sources.");
			return changeRegistration(root, key, action, undefined, guard);
		}
		if (selected?.kind !== "repository" || selected.error) throw new Error("Unknown project key.");
		if (action === "detach") return changeRegistration(root, key, action, undefined, guard);
	}
	const choice = input.projects?.[0];
	if (!choice || input.projects.length !== 1) throw new Error("Choose one checkout.");
	const project = selectedProject(access, choice);
	const verifySource = async () => {
		await guard();
		checkSource(access, project.source);
	};
	if (action === "register") return registerProject(root, project, verifySource);
	if (action === "import" && input.consent === true)
		return registerProject(root, { source: project.source, importLocal: true }, verifySource);
	if (action === "relocate" && key) return changeRegistration(root, key, action, project.source, verifySource);
	throw new Error("Confirm the selected project change.");
}
