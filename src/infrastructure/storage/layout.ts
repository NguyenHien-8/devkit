import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { rename, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
	directory,
	directoryIdentity,
	externalWorkspace,
	inside,
	layoutJournal,
	marker,
	ownerPath,
	ownerRelative,
	type Registry,
	registry,
	repositoryIds,
	sourceBinding,
	validateRegistry,
	workspaceMarker,
} from "../../../shared/external-storage.ts";
import { assertActiveLocksHeld, withFileLock } from "../../../shared/file-lock.ts";
import { serializeConfig } from "./config-serialization.ts";
import { resolveDevKitDirectory } from "./devkit-directory.ts";
import { parseConfig } from "./parse-config.ts";
import { pinOwner, withScopeLocks } from "./scope-registry.ts";
import { atomicFile, exists, inventory } from "./storage-transfer.ts";
import { decodeUtf8 } from "./utf8.ts";

type Step = { id: string; stage?: string; identity: string; digest: string };
type Journal = {
	version: 1;
	root: string;
	before: Registry;
	after: Registry;
	config: string;
	updated: string;
	steps: Step[];
};
function configFile(root: string, leaf = false) {
	const { configPath: path, devkitPath } = resolveDevKitDirectory(root);
	if (
		!path ||
		!devkitPath ||
		!inside(root, directory(dirname(path))) ||
		!inside(root, directory(devkitPath)) ||
		devkitPath === root ||
		inside(join(root, "continuity"), devkitPath) ||
		(!leaf && devkitPath !== join(root, "devkit"))
	)
		throw new Error("Invalid workspace config.");
	const s = lstatSync(path);
	if (!s.isFile() || s.nlink !== 1) throw new Error("Unsafe workspace config.");
	return path;
}
function paths(root: string, j: Journal, s: Step) {
	if (s.stage && !/^\.pending-[a-f0-9-]{36}$/.test(s.stage)) throw new Error("Invalid stage.");
	return { from: s.stage ? join(root, s.stage) : ownerPath(root, s.id, j.before), to: ownerPath(root, s.id, j.after) };
}
const digest = (path: string) => inventory(directory(path), readdirSync(path).sort());
function same(a: unknown, b: unknown) {
	return JSON.stringify(a) === JSON.stringify(b);
}
function keys(data: Registry) {
	return [...data.groups.map((g) => g.id), ...(data.repositories ?? [])];
}
async function rollback(root: string, j: Journal) {
	const path = configFile(root);
	const raw = decodeUtf8(readFileSync(path));
	const data = marker(root, workspaceMarker);
	const committed = same(data, j.after);
	if (
		directoryIdentity(root) !== j.root ||
		(!committed && !same({ ...data, groups: data.groups ?? [] }, j.before)) ||
		(raw !== j.config && raw !== j.updated)
	)
		throw new Error("Layout changed. Inspect transaction before recovery.");
	if (committed && raw !== j.updated) throw new Error("Committed configuration changed.");
	const ids = keys(j.after);
	if (new Set(j.steps.map((s) => s.id)).size !== j.steps.length || j.steps.some((s) => !ids.includes(s.id)))
		throw new Error("Invalid journal owners.");
	const active = (parseConfig(root, path, j.config).projects ?? []).map((p) => {
		const id = j.after.repositories?.find((id) => ownerRelative(root, id, j.before) === p);
		if (!id) throw new Error("Invalid prior membership.");
		return id;
	});
	for (const s of j.steps) if (s.stage && j.after.repositories?.includes(s.id)) active.push(s.id);
	if (
		serializeConfig(
			{ ...parseConfig(root, path, j.config), projects: active.map((id) => ownerRelative(root, id, j.after)) },
			j.config,
			path,
		) !== j.updated
	)
		throw new Error("Invalid journal configuration.");
	const moves = j.steps.map((s) => ({ ...paths(root, j, s), s }));
	for (const { from, to, s } of moves) {
		const moved = exists(to);
		const actual = moved ? to : from;
		if (moved === exists(from) || (!moved && committed) || directoryIdentity(actual) !== s.identity)
			throw new Error("Conflicting layout. Inspect both names.");
		const children = moves.filter((m) => dirname(m.to) === actual && exists(m.to)).map((m) => basename(m.to));
		if (
			(await inventory(
				directory(actual),
				readdirSync(actual)
					.filter((name) => !children.includes(name))
					.sort(),
			)) !== s.digest
		)
			throw new Error("Storage integrity changed during recovery.");
	}
	for (const step of j.steps.slice().reverse()) {
		const { from, to } = paths(root, j, step);
		const moved = exists(to);
		if (moved === exists(from) || (!moved && committed) || directoryIdentity(moved ? to : from) !== step.identity)
			throw new Error("Conflicting layout. Inspect both names.");
		if (!committed && moved) {
			directory(dirname(from));
			assertActiveLocksHeld();
			await rename(to, from);
		}
	}
	if (!committed && raw !== j.config) await atomicFile(path, j.config);
	assertActiveLocksHeld();
	await unlink(join(root, layoutJournal));
	return committed ? "committed" : "rolled back";
}
export async function recoverLayout(path: string) {
	const root = directory(path);
	if (!externalWorkspace(root)) throw new Error("Not a workspace.");
	const file = join(root, workspaceMarker);
	return withFileLock(file + ".lock", { requireTarget: file, retries: 100 }, async () => {
		const pending = join(root, layoutJournal);
		const fileInfo = lstatSync(pending, { bigint: true });
		if (fileInfo.isFile() && fileInfo.nlink === 2n) {
			for (const name of readdirSync(root)) {
				if (!/^\.pending-[a-f0-9-]{36}$/.test(name)) continue;
				const path = join(root, name);
				const alias = lstatSync(path, { bigint: true });
				if (alias.dev === fileInfo.dev && alias.ino === fileInfo.ino) {
					assertActiveLocksHeld();
					await unlink(path);
					break;
				}
			}
		}
		const j: Journal = marker(root, layoutJournal);
		if (!j || !Array.isArray(j.steps)) throw new Error("Missing layout transaction.");
		validateRegistry(j.before);
		validateRegistry(j.after);
		if (j.before.id !== j.after.id || j.after.version !== 2) throw new Error("Invalid transaction.");
		return withScopeLocks(root, [".", ...keys(j.after)], () => rollback(root, j));
	});
}
export async function publishLayout(
	root: string,
	after: Registry,
	stages = new Map<string, string>(),
	preview = false,
	expected?: string,
) {
	const before = registry(root);
	validateRegistry(after);
	const path = configFile(root);
	const config = decodeUtf8(readFileSync(path));
	const cfg = parseConfig(root, path, config);
	const active = (cfg.projects ?? []).map((p) => {
		const id = repositoryIds(root, before).find((k) => ownerRelative(root, k, before) === p);
		if (!id) throw new Error("Invalid active repository path.");
		return id;
	});
	for (const id of stages.keys()) if (after.repositories?.includes(id)) active.push(id);
	const updated = serializeConfig(
		{ ...cfg, projects: active.map((id) => ownerRelative(root, id, after)) },
		config,
		path,
	);
	const j: Journal = { version: 1, root: directoryIdentity(root), before, after, config, updated, steps: [] };
	const moving = keys(after).filter(
		(id) => stages.has(id) || ownerPath(root, id, before) !== ownerPath(root, id, after),
	);
	moving.sort(
		(a, b) => ownerRelative(root, a, after).split("/").length - ownerRelative(root, b, after).split("/").length,
	);
	for (const id of moving) {
		// A moved group carries descendants with it, including detached repositories.
		if (before.version === 2 && before.groups.some((g) => g.members.includes(id) && moving.includes(g.id))) continue;
		const stage = stages.get(id);
		const step: Step = { id, stage: stage ? basename(stage) : undefined, identity: "", digest: "" };
		const { from, to } = paths(root, j, step);
		if (exists(to)) throw new Error("Storage destination already exists.");
		if (!j.steps.some((s) => paths(root, j, s).to === dirname(to))) directory(dirname(to));
		step.identity = directoryIdentity(from);
		step.digest = await digest(from);
		j.steps.push(step);
	}
	const revision = createHash("sha256").update(JSON.stringify(j)).digest("hex");
	const result = { revision, owners: moving, from: before.version, to: after.version, applied: !preview };
	if (preview) return result;
	if (expected !== undefined && revision !== expected) throw new Error("Stale layout preview.");
	if (!same(registry(root), before) || decodeUtf8(readFileSync(path)) !== config) throw new Error("Workspace changed.");
	const journal = join(root, layoutJournal);
	await atomicFile(journal, JSON.stringify(j), "create");
	try {
		for (const s of j.steps) {
			const { from, to } = paths(root, j, s);
			directory(dirname(to));
			if (exists(to) || directoryIdentity(from) !== s.identity) throw new Error("Layout changed.");
			assertActiveLocksHeld();
			await rename(from, to);
			if (directoryIdentity(to) !== s.identity || (await digest(to)) !== s.digest)
				throw new Error("Storage integrity check failed.");
		}
		if (decodeUtf8(readFileSync(path)) !== config) throw new Error("Workspace changed.");
		if (config !== updated) await atomicFile(path, updated);
		assertActiveLocksHeld();
		await atomicFile(join(root, workspaceMarker), JSON.stringify(after, null, 2));
	} catch (error) {
		await rollback(root, j);
		throw error;
	}
	await unlink(journal);
	return result;
}
export async function migrateLayout(path: string, apply = false, expected?: string) {
	const root = directory(path);
	if (!externalWorkspace(root)) throw new Error("Not an external workspace.");
	const file = join(root, workspaceMarker);
	return withFileLock(file + ".lock", { requireTarget: file, retries: 100 }, async () => {
		const old = registry(root);
		if (old.version !== 1 || !old.id) throw new Error("Expected version 1 workspace with verified identity.");
		if (apply && !expected) throw new Error("Preview and supply --expected.");
		const repositories = repositoryIds(root);
		for (const id of repositories)
			if (!sourceBinding(ownerPath(root, id, old))) throw new Error("Missing source binding.");
		const flatGroups = join(root, "scopes");
		if (exists(flatGroups) && !same(readdirSync(directory(flatGroups)).sort(), old.groups.map((g) => g.id).sort()))
			throw new Error("Unexpected flat scope entries.");
		const after: Registry = {
			...old,
			version: 2,
			repositories,
			groups: old.groups,
		};
		validateRegistry(after);
		return withScopeLocks(root, [".", ...keys(after)], () => {
			const seen = new Set<string>();
			after.legacyPins = Object.fromEntries(
				[".", ...keys(after)].map((id) => {
					const path = id === "." ? root : ownerPath(root, id, old);
					const file = configFile(path, repositories.includes(id));
					const cfg = parseConfig(path, file, decodeUtf8(readFileSync(file)));
					if (id !== "." && cfg.projects?.length) throw new Error("Nested config in flat owner.");
					const binding = sourceBinding(path);
					if (binding) {
						if (seen.has(binding.identity)) throw new Error("Duplicate checkout.");
						seen.add(binding.identity);
					}
					const pin = pinOwner(path, id === ".");
					if (!pin) throw new Error("Missing owner identity.");
					return [id, pin.stamp];
				}),
			);
			return publishLayout(root, after, new Map(), !apply, expected);
		});
	});
}
