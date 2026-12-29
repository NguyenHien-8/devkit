import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { directory, externalWorkspace } from "../../../../shared/external-storage.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { exists } from "../../../infrastructure/storage/storage-transfer.ts";
import { readWorkspaceProjects } from "../../../infrastructure/storage/workspace.ts";
import {
	changeRegistration,
	createExternal,
	discoverRepositories,
	registerProject,
	type Selection,
	setupProject,
} from "./external.ts";

export interface SetupAccess {
	sources: string;
	storage: string;
}
export interface SetupInput {
	mode: "create" | "open" | "local";
	folder: string;
	name: string;
	projects: Selection[];
	consent: boolean;
	action?: "register" | "detach" | "relocate";
	key?: string;
}

export async function setupOptions(access: SetupAccess) {
	const parent = directory(access.storage);
	const workspaces: string[] = [];
	const members: Record<string, { id: string; name: string; offline: boolean }[]> = Object.create(null);
	for (const entry of await readdir(parent, { withFileTypes: true })) {
		if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
		const path = join(parent, entry.name);
		if (!externalWorkspace(path)) continue;
		workspaces.push(entry.name);
		const entries = await readWorkspaceProjects(path);
		members[entry.name] = entries.map((project) => ({
			id: project.id,
			name: project.name ?? project.id,
			offline: Boolean(project.sourceUnavailable),
		}));
	}
	return {
		sources: directory(access.sources),
		storage: parent,
		workspaces: workspaces.sort(),
		members,
		repositories: await discoverRepositories(access.sources),
	};
}

export async function configureWorkspace(access: SetupAccess, input: SetupInput) {
	const options = await setupOptions(access);
	if (!input || !["open", "local", "create"].includes(input.mode)) throw new Error("Choose a storage mode.");
	if (input.mode === "open") {
		if (!options.workspaces.includes(input.folder)) throw new Error("Select an available workspace.");
		const root = directory(join(options.storage, input.folder));
		const members = await readWorkspaceProjects(root);
		for (const member of members) {
			if (member.error) throw new Error(member.error);
			if (member.sourceRoot && !member.sourceUnavailable && !options.repositories.includes(member.sourceRoot))
				throw new Error("Workspace has a checkout outside the selected sources. Restart setup with a common parent.");
		}
		if (input.action)
			await manageProject(
				root,
				input,
				options.repositories,
				members.map((m) => m.id),
			);
		return root;
	}
	const projects = selectedProjects(input, options.repositories);
	if (input.mode === "local") {
		const project = projects[0];
		if (!project || projects.length !== 1 || input.consent !== true)
			throw new Error("Confirm writing to one selected repository.");
		const path = project.source;
		if (resolveDevKitDirectory(path).configPath)
			throw new Error("Project already configured. Open it with devkit browser from the repository.");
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
	if (typeof input.folder !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(input.folder))
		throw new Error("Use letters, digits, underscores or hyphens for the new folder.");
	const target = join(options.storage, input.folder);
	await createExternal(target, input.name, projects);
	return target;
}

function selectedProjects(input: SetupInput, repositories: string[]) {
	if (!Array.isArray(input.projects) || !input.projects.length) throw new Error("Select a repository.");
	return input.projects.map(({ source, name, prefix, architecture }) => {
		if (!repositories.includes(source)) throw new Error("Repository is outside the selection or no longer available.");
		return {
			source,
			name: name?.trim() || basename(source),
			prefix: prefix?.trim(),
			architecture: architecture === true,
		};
	});
}

async function manageProject(root: string, input: SetupInput, repositories: string[], ids: string[]) {
	const { action, key } = input;
	if (action !== "register") {
		if (!key || !ids.includes(key) || input.consent !== true) throw new Error("Confirm the selected project change.");
		if (action === "detach") return changeRegistration(root, key, "detach");
		if (action !== "relocate") throw new Error("Unsupported workspace action.");
	}
	const projects = selectedProjects(input, repositories);
	const project = projects[0];
	if (!project || projects.length !== 1) throw new Error("Choose one checkout.");
	if (action === "register") return registerProject(root, project);
	if (key) return changeRegistration(root, key, "relocate", project.source);
}
