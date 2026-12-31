import { randomUUID } from "node:crypto";
import { lstatSync } from "node:fs";
import { mkdir, readdir, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { hasArchitecture } from "@devkit/architecture/references";
import {
	assertOutsideGit,
	checkoutIdentity,
	directory,
	directoryIdentity,
	externalWorkspace,
	inside,
	sourceBinding,
	sourceMarker,
	workspaceMarker,
} from "../../../../shared/external-storage.ts";
import { assertActiveLocksHeld, withFileLock } from "../../../../shared/file-lock.ts";
import { localGit } from "../../../../shared/git.ts";
import { Core } from "../../../app/devkit.ts";
import { initializeProject } from "../../../app/init.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { FileSystem } from "../../../infrastructure/storage/operations.ts";
import { type Group, registry, withScopeLocks } from "../../../infrastructure/storage/scope-registry.ts";
import {
	atomicFile,
	copyVerified,
	exists,
	inventory,
	restoreCheckout,
	transferPaths,
} from "../../../infrastructure/storage/storage-transfer.ts";
import { readWorkspaceProjects } from "../../../infrastructure/storage/workspace.ts";

export async function repository(path: string) {
	const source = directory(path);
	const git = lstatSync(join(source, ".git"), { throwIfNoEntry: false });
	if (!git || (!git.isFile() && !git.isDirectory())) throw new Error("Select a Git checkout: " + source);
	const result = Bun.spawn([localGit(), "-C", source, "rev-parse", "--show-toplevel"], {
		stdin: "ignore",
		stdout: "pipe",
		stderr: "ignore",
		env: { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_OPTIONAL_LOCKS: "0" },
	});
	const output = await new Response(result.stdout).text();
	if ((await result.exited) || resolve(output.trim()) !== source) throw new Error("Invalid Git checkout: " + source);
	return source;
}

export async function discoverRepositories(folder: string) {
	const repos: string[] = [];
	async function visit(root: string) {
		if (exists(join(root, workspaceMarker))) return;
		if (exists(join(root, ".git"))) {
			try {
				repos.push(await repository(root));
			} catch {}
			return;
		}
		const children = await readdir(root, { withFileTypes: true });
		for (const child of children) {
			if (!child.isDirectory() || child.isSymbolicLink() || child.name === "node_modules" || child.name === ".git")
				continue;
			const path = join(root, child.name);
			try {
				await visit(directory(path));
			} catch (error) {
				if (!["ENOENT", "EACCES", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
			}
		}
	}
	await visit(directory(folder));
	return repos.sort();
}

export interface Selection {
	source: string;
	name?: string;
	prefix?: string;
	architecture?: boolean;
	importLocal?: boolean;
	id?: string;
}

export function checkName(value: string) {
	if (!value.trim() || value.length > 120 || /[\r\n\0]/.test(value))
		throw new Error("Enter a single-line project name.");
	return value.trim();
}

export async function setupProject(data: string, selection: Selection, filesystemOnly: boolean) {
	const projectName = checkName(selection.name ?? basename(selection.source));
	await initializeProject(new Core(data, { enableWatchers: false }), {
		projectName,
		filesystemOnly,
		advancedConfig: { taskPrefix: selection.prefix },
	});
	if (selection.architecture) {
		const { initializeGroma } = await import("@devkit/architecture");
		await initializeGroma(data, { projectName, directory: "groma", agentInstructions: false });
	}
}

function checkoutPin(path: string) {
	const source = directory(path);
	return { source, identity: directoryIdentity(source), gitIdentity: checkoutIdentity(source) };
}
function assertCheckout(pin: { source: string; identity: string; gitIdentity?: string }) {
	if (
		directoryIdentity(pin.source) !== pin.identity ||
		(pin.gitIdentity && checkoutIdentity(pin.source) !== pin.gitIdentity)
	)
		throw new Error("Selected checkout changed.");
}

async function prepare(root: string, selection: Selection, approved?: ReturnType<typeof checkoutPin>) {
	const source = await repository(selection.source);
	if (approved) {
		if (source !== approved.source) throw new Error("Selected checkout changed.");
		assertCheckout(approved);
	}
	if (inside(root, source) || inside(source, root)) throw new Error("Keep storage and checkouts separate.");
	const id = selection.id ?? "p-" + randomUUID();
	if (!/^[a-z][a-z0-9-]{0,62}$/.test(id) || ["root", "con", "prn", "aux", "nul", "workspace"].includes(id))
		throw new Error("Use a unique lowercase project key starting with a letter.");
	return {
		id,
		...(approved ?? checkoutPin(source)),
		generation: randomUUID(),
		version: 1,
	};
}

async function register(
	root: string,
	choices: Selection[],
	discovery = false,
	approved?: ReturnType<typeof checkoutPin>,
) {
	const parent = directory(join(root, "projects"));
	const fs = new FileSystem(root);
	const config = await fs.loadConfig();
	if (!config) throw new Error("Missing workspace configuration.");
	const projects = [...(config.projects ?? [])];
	const seen = new Set<string>();
	const sources = new Map<string, { identity: string; gitIdentity?: string }>();
	for (const id of await readdir(parent)) {
		if (id.startsWith(".")) continue;
		const binding = sourceBinding(join(parent, id));
		if (binding) {
			if (seen.has(binding.identity) || sources.has(binding.source)) throw new Error("Duplicate checkout binding.");
			seen.add(binding.identity);
			sources.set(binding.source, binding);
		}
	}
	const pending = [];
	const ids: string[] = [];
	for (const choice of choices) {
		const binding = await prepare(root, choice, approved);
		const { id, identity, source } = binding;
		const data = join(parent, id);
		const known = sources.get(source);
		if (discovery && known?.identity === identity && (!known.gitIdentity || known.gitIdentity === binding.gitIdentity))
			continue;
		if (
			discovery &&
			(resolveDevKitDirectory(source).configPath ||
				["devkit", ".devkit", "devkit.config.yml", "devkit.config.yaml"].some((file) => exists(join(source, file))) ||
				hasArchitecture(source))
		)
			throw new Error("Review existing data and use workspace register --import-local: " + source);
		if (
			ids.includes(id) ||
			projects.includes("./projects/" + id) ||
			registry(root).groups.some((group) => group.id === id) ||
			exists(data) ||
			exists(join(root, "scopes", id)) ||
			seen.has(identity) ||
			sources.has(source)
		)
			throw new Error("Project or key already registered. Use relocate or restore a detached key.");
		seen.add(identity);
		sources.set(source, binding);
		ids.push(id);
		pending.push({ choice, binding, data, stage: join(parent, ".pending-" + randomUUID()) });
	}
	if (!pending.length) return [];
	for (const { choice, binding, stage } of pending) {
		const { source } = binding;
		await mkdir(stage);
		await writeFile(join(stage, sourceMarker), JSON.stringify({ ...binding, id: basename(stage) }), { flag: "wx" });
		if (choice.importLocal) {
			if (choice.name || choice.prefix || choice.architecture)
				throw new Error("Import retains existing settings. Omit name, prefix and architecture overrides.");
			assertCheckout(binding);
			await copyVerified(source, stage);
			const migrated = new FileSystem(stage);
			const previous = await migrated.loadConfig();
			if (!previous || previous.projects?.length) throw new Error("Import one leaf project at a time.");
			await migrated.saveConfig(previous);
		} else await setupProject(stage, choice, true);
		if (hasArchitecture(stage)) {
			const { initializeArchitectureHub } = await import("@devkit/architecture");
			await initializeArchitectureHub(root);
		}
		await atomicFile(join(stage, sourceMarker), JSON.stringify(binding, null, 2));
	}
	const published: typeof pending = [];
	try {
		for (const item of pending) {
			const { stage, data, binding } = item;
			assertCheckout(binding);
			if (exists(data)) throw new Error("Checkout or destination changed.");
			assertActiveLocksHeld();
			await rename(stage, data);
			published.push(item);
			projects.push("./projects/" + binding.id);
		}
		await fs.saveConfig({ ...config, projects });
	} catch (error) {
		assertActiveLocksHeld();
		const latest = await new FileSystem(root).loadConfig();
		for (const { stage, data, binding } of published.reverse()) {
			if (
				latest &&
				!latest.projects?.includes("./projects/" + binding.id) &&
				sourceBinding(data)?.generation === binding.generation &&
				!exists(stage)
			)
				await rename(data, stage);
		}
		throw error;
	}
	return ids;
}

export async function createExternal(destination: string, name: string, choices: Selection[], projectName?: string) {
	const target = resolve(destination);
	const parent = directory(dirname(target));
	assertOutsideGit(parent);
	for (let ancestor = parent; ; ancestor = dirname(ancestor)) {
		if (exists(join(ancestor, workspaceMarker))) throw new Error("Choose storage outside existing workspaces.");
		if (dirname(ancestor) === ancestor) break;
	}
	if (exists(target)) throw new Error("Choose a new workspace directory.");
	const stage = join(parent, ".pending-" + randomUUID());
	await mkdir(stage, { mode: 0o700 });
	await writeFile(join(stage, workspaceMarker), JSON.stringify({ version: 1, id: randomUUID(), groups: [] }), {
		flag: "wx",
	});
	await mkdir(join(stage, "projects"));
	await setupProject(stage, { name, source: stage }, true);
	const ids = choices.length ? await register(stage, choices) : [];
	if (projectName !== undefined) await createGroup(stage, "project", projectName, ids);
	const failed = (await readWorkspaceProjects(stage)).find((entry) => entry.error);
	if (failed) throw new Error(failed.error);
	if (exists(target)) throw new Error("Workspace destination is in use.");
	assertActiveLocksHeld();
	await rename(stage, target);
	return ids;
}

type Guard = () => Promise<void>;
export async function editWorkspace<T>(root: string, action: () => Promise<T>, guard?: Guard) {
	if (!externalWorkspace(root)) throw new Error("Open an external DevKit workspace first.");
	const identity = directoryIdentity(root);
	const marker = join(root, workspaceMarker);
	return withFileLock(`${marker}.lock`, { requireTarget: marker, retries: 100 }, async () => {
		if (directoryIdentity(root) !== identity || !externalWorkspace(root)) throw new Error("Workspace changed.");
		const entries = await readWorkspaceProjects(root);
		if (!guard) return action();
		// The Dashboard revision covers all displayed owners, including detached
		// repositories. Take the complete ordered set before rechecking it.
		const stored = (await readdir(directory(join(root, "projects")))).filter((id) => /^[a-z][a-z0-9-]*$/.test(id));
		return withScopeLocks(root, [".", ...entries.map((entry) => entry.id), ...stored], async () => {
			assertActiveLocksHeld();
			if (directoryIdentity(root) !== identity || !externalWorkspace(root)) throw new Error("Workspace changed.");
			await guard();
			assertActiveLocksHeld();
			return action();
		});
	});
}

export function registerProject(root: string, selection: Selection, guard?: Guard) {
	const approved = guard ? checkoutPin(selection.source) : undefined;
	return editWorkspace(root, () => register(root, [selection], false, approved), guard);
}

export function changeRegistration(
	root: string,
	id: string,
	action: "detach" | "restore" | "relocate",
	path?: string,
	guard?: Guard,
) {
	const approved = guard && action === "relocate" && path ? checkoutPin(path) : undefined;
	return editWorkspace(
		root,
		() =>
			withScopeLocks(root, [".", id], async () => {
				const parent = directory(join(root, "projects"));
				if (!/^[a-z][a-z0-9-]*$/.test(id) || !(await readdir(parent)).includes(id))
					throw new Error("Unknown project key: " + id);
				const data = join(parent, id);
				const binding = sourceBinding(data);
				if (!binding) throw new Error("Missing source binding.");
				const fs = new FileSystem(root);
				const config = await fs.loadConfig();
				if (!config) throw new Error("Missing workspace configuration.");
				const projects = config.projects ?? [];
				const key = "./projects/" + id;
				if (action === "relocate") {
					if (!path) throw new Error("Choose the new checkout path.");
					const next = await prepare(root, { id, source: path }, approved);
					if (
						next.source === binding.source &&
						next.identity === binding.identity &&
						next.gitIdentity === binding.gitIdentity
					)
						return;
					for (const other of await readdir(parent)) {
						if (other === id || other.startsWith(".")) continue;
						const saved = sourceBinding(join(parent, other));
						if (saved?.identity === next.identity || saved?.source === next.source)
							throw new Error("Checkout already registered.");
					}
					assertCheckout(next);
					await atomicFile(join(data, sourceMarker), JSON.stringify(next, null, 2));
					return;
				}
				if (action === "restore" ? projects.includes(key) : !projects.includes(key))
					throw new Error("Check the project registration status.");
				if (action === "restore") {
					if (
						directoryIdentity(binding.source) !== binding.identity ||
						(binding.gitIdentity && checkoutIdentity(binding.source) !== binding.gitIdentity)
					)
						throw new Error("Source unavailable or replaced.");
					const restored = await new FileSystem(data).loadConfig();
					if (!restored || restored.projects?.length) throw new Error("Invalid stored project.");
					for (const entry of await readWorkspaceProjects(root)) {
						if (
							entry.kind === "repository" &&
							(entry.sourceRoot === binding.source || sourceBinding(entry.path)?.identity === binding.identity)
						)
							throw new Error("Checkout already registered.");
					}
					assertCheckout(binding);
					await atomicFile(
						join(data, sourceMarker),
						JSON.stringify(
							{
								version: 1,
								id,
								source: binding.source,
								identity: binding.identity,
								gitIdentity: binding.gitIdentity,
								generation: randomUUID(),
							},
							null,
							2,
						),
					);
				}
				await fs.saveConfig({
					...config,
					projects: action === "restore" ? [...projects, key] : projects.filter((p) => p !== key),
				});
			}),
		guard,
	);
}

/** Restore into a new folder or, with explicit consent, the bound source checkout. */
export function restoreLocal(root: string, id: string, destination: string, apply: boolean) {
	return editWorkspace(root, () =>
		withScopeLocks(root, [id], async () => {
			const project = (await readWorkspaceProjects(root)).find((entry) => entry.id === id);
			if (!project || project.error || !project.sourceRoot) throw new Error("Select an available project by key.");
			const target = resolve(destination);
			const parent = directory(dirname(target));
			if (inside(root, target) || inside(target, root)) throw new Error("Choose a directory outside external storage.");
			const checkout = exists(target);
			const paths = transferPaths(project.path);
			const digest = await inventory(project.path, paths);
			if (checkout) {
				if (!project.sourceRoot || target !== project.sourceRoot || project.sourceUnavailable)
					throw new Error("Choose an unused folder or the bound source checkout.");
				await repository(target);
				await restoreCheckout(project.path, target, id, paths, digest, apply);
			} else if (apply) {
				const stage = join(parent, ".pending-" + randomUUID());
				await mkdir(stage, { mode: 0o700 });
				await copyVerified(project.path, stage);
				if (digest !== (await inventory(stage, paths)) || exists(target))
					throw new Error("Transfer changed. Review the destination and retry.");
				assertActiveLocksHeld();
				await rename(stage, target);
			}
			return { paths, digest, target, applied: apply };
		}),
	);
}

export { withScopeLocks };

async function saveGroups(root: string, groups: Group[]) {
	const current = registry(root);
	await atomicFile(join(root, workspaceMarker), JSON.stringify({ ...current, groups }, null, 2));
}

export function createGroup(root: string, kind: Group["kind"], name: string, members: string[], guard?: Guard) {
	return editWorkspace(
		root,
		async () => {
			if (!["project", "organization"].includes(kind) || !members.length || new Set(members).size !== members.length)
				throw new Error("Choose a project or organization with distinct members.");
			const entries = await readWorkspaceProjects(root);
			for (const key of members) {
				const child = entries.find((item) => item.id === key);
				if (!child || child.error || child.parentId || child.kind !== (kind === "project" ? "repository" : "project"))
					throw new Error("Unknown, already assigned or invalid member: " + key);
			}
			const id = (kind === "project" ? "project-" : "org-") + randomUUID();
			const parent = join(root, "scopes");
			await mkdir(parent, { recursive: true });
			directory(parent);
			const stage = join(parent, ".pending-" + randomUUID());
			await mkdir(stage);
			await setupProject(stage, { source: stage, name }, true);
			const { initializeArchitectureHub } = await import("@devkit/architecture");
			await initializeArchitectureHub(stage);
			await initializeArchitectureHub(root);
			return withScopeLocks(
				root,
				entries.filter((e) => members.includes(e.id) || members.includes(e.parentId ?? "")).map((e) => e.id),
				async () => {
					assertActiveLocksHeld();
					await rename(stage, join(parent, id));
					try {
						await saveGroups(root, [...registry(root).groups, { id, kind, members }]);
					} catch (error) {
						assertActiveLocksHeld();
						if (!registry(root).groups.some((g) => g.id === id) && !exists(stage))
							await rename(join(parent, id), stage);
						throw error;
					}
					return id;
				},
			);
		},
		guard,
	);
}

export function moveMember(root: string, id: string, parent: string, guard?: Guard) {
	return editWorkspace(
		root,
		async () => {
			const entries = await readWorkspaceProjects(root);
			const member = entries.find((item) => item.id === id);
			const { groups } = registry(root);
			const next = groups.find((group) => group.id === parent);
			if (
				!member ||
				member.error ||
				member.kind === "organization" ||
				(parent !== "." &&
					(!next ||
						!entries.some((e) => e.id === parent && !e.error) ||
						next.kind !== (member.kind === "repository" ? "project" : "organization")))
			)
				throw new Error("Invalid scope or parent.");
			if ((member.parentId ?? ".") === parent) return;
			const previous = groups.find((group) => group.id === member.parentId);
			if (previous) {
				if (previous.members.length === 1) throw new Error("Cannot remove the last member.");
				previous.members = previous.members.filter((key) => key !== id);
			}
			next?.members.push(id);
			for (const group of groups)
				if (group === previous || group === next || group.id === id) group.generation = randomUUID();
			const affected = entries.filter((e) => e.ancestors?.some((a) => a.id === parent || a.id === member.parentId));
			return withScopeLocks(
				root,
				[id, ...(member.children ?? []), parent, member.parentId ?? ".", ...affected.map((e) => e.id)],
				() => saveGroups(root, groups),
			);
		},
		guard,
	);
}

export function renameScope(root: string, id: string, name: string, guard?: Guard) {
	return editWorkspace(
		root,
		() =>
			withScopeLocks(root, [id], async () => {
				const entry = (await readWorkspaceProjects(root)).find((item) => item.id === id);
				if (!entry || entry.error) throw new Error("Unknown scope.");
				const fs = new FileSystem(entry.path);
				const config = await fs.loadConfig();
				if (!config) throw new Error("Missing configuration.");
				await fs.saveConfig({ ...config, projectName: checkName(name) });
			}),
		guard,
	);
}

export async function discoverAndRegister(root: string, folder: string) {
	const found = await discoverRepositories(folder);
	return editWorkspace(root, () =>
		register(
			root,
			found.map((source) => ({ source })),
			true,
		),
	);
}
