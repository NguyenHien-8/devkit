import { lstatSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { assertOutsideGit, directory, directoryIdentity, inside } from "../../../../shared/external-storage.ts";
import { assertActiveLocksHeld, withFileLock } from "../../../../shared/file-lock.ts";
import { atomicFile } from "../../../infrastructure/storage/storage-transfer.ts";
import { decodeUtf8 } from "../../../infrastructure/storage/utf8.ts";
import { isValidTaskId } from "../../tasks/domain/task-id.ts";
import { digestPattern, hash, label, type State, validate } from "../domain/checkpoint.ts";

const info = (path: string) => lstatSync(path, { throwIfNoEntry: false });
export function privateDirectory(path: string, create: boolean) {
	if (!info(path)) {
		if (!create) return false;
		try {
			mkdirSync(path, { mode: 0o700 });
		} catch (error) {
			if (!info(path)) throw error;
		}
	}
	directory(path);
	assertOutsideGit(path);
	const stat = lstatSync(path);
	if (process.platform !== "win32" && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()))
		throw new Error("Use a private continuity directory owned by this user.");
	return true;
}

export function readCheckpointFile(path: string) {
	const stat = info(path);
	if (!stat) return;
	if (!stat.isFile() || stat.nlink !== 1 || stat.size > 128 * 1024) throw new Error("Unsafe checkpoint file.");
	return decodeUtf8(readFileSync(path));
}

export function checkpointStore(
	store: string | undefined,
	roots: string[],
	owner: string,
	agent: string,
	managed?: string,
) {
	if (store && (!isAbsolute(store) || store.split(/[\\/]/).includes("..") || /^[/\\]{2}/.test(store)))
		throw new Error("Select a local absolute checkpoint directory.");
	const base = managed ? join(managed, "continuity") : resolve(store ?? join(homedir(), ".devkit-continuity"));
	const parent = directory(dirname(base));
	const parentPin = directoryIdentity(parent);
	assertOutsideGit(parent);
	if (!digestPattern.test(owner) || (!managed && roots.some((root) => inside(root, base))))
		throw new Error("Keep checkpoints outside project and data roots.");
	const folder = join(
		base,
		managed ? "agent-" + label(agent) + "-" + hash(agent).slice(0, 8) : hash([owner, label(agent)]),
	);
	function taskFolder(task: string, create = false) {
		if (!managed) return folder;
		if (task !== task.trim() || !isValidTaskId(task)) throw new Error("Invalid checkpoint task.");
		const path = join(folder, task);
		privateDirectory(path, create);
		return path;
	}
	const pointer = (task: string, previous = false) =>
		managed
			? join(taskFolder(task), previous ? "previous" : "current")
			: join(folder, taskKey(task) + (previous ? ".previous" : ".current"));
	const taskKey = (id: string) => hash(["task", id]);
	function ensure(create = false) {
		if (directoryIdentity(dirname(base)) !== parentPin) throw new Error("Storage parent changed.");
		return privateDirectory(base, create) && privateDirectory(folder, create);
	}
	function load(task: string, previous = false) {
		if (!ensure()) return;
		const path = pointer(task, previous);
		try {
			const id = readCheckpointFile(path);
			if (id === undefined) {
				if (!previous && info(pointer(task, true))) throw new Error();
				return;
			}
			if (!digestPattern.test(id)) throw new Error();
			const content = readCheckpointFile(join(taskFolder(task), id + ".json"));
			if (!content) throw new Error();
			const state: State = JSON.parse(content);
			if (
				content !== JSON.stringify(state) ||
				hash(state) !== id ||
				state.task !== task ||
				state.owner !== owner ||
				state.agent !== agent
			)
				throw new Error();
			validate(state);
			return { id, state };
		} catch {
			throw new Error("Checkpoint integrity failure. Inspect the previous snapshot with resume --recover-previous.");
		}
	}
	async function lock<T>(key: string, fn: () => Promise<T>) {
		ensure(true);
		const pin = directoryIdentity(folder);
		return withFileLock(join(folder, key + ".lock"), { retries: 50 }, async () => {
			if (!ensure() || directoryIdentity(folder) !== pin) throw new Error("Checkpoint storage changed.");
			assertActiveLocksHeld();
			return fn();
		});
	}
	async function publish(state: State, expected?: string, recover = false, signal?: AbortSignal) {
		validate(state);
		if (state.owner !== owner || state.agent !== agent || state.parent !== (expected ?? null))
			throw new Error("Checkpoint scope changed.");
		const key = taskKey(state.task);
		return lock(key, async () => {
			const location = taskFolder(state.task, true);
			const current = pointer(state.task);
			if (recover) {
				let damaged = false;
				try {
					load(state.task);
				} catch {
					damaged = true;
				}
				if (!damaged || !expected) throw new Error("Recover only a damaged checkpoint.");
				const stat = info(current);
				if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error("Unsafe current pointer.");
			}
			const last = load(state.task, recover);
			if (last?.id !== expected) throw new Error("Checkpoint changed. Resume and supply --expected.");
			const id = hash(state);
			const path = join(location, id + ".json");
			const body = JSON.stringify(state);
			if (Buffer.byteLength(body) > 128 * 1024) throw new Error("Checkpoint too large.");
			// Commit the immutable snapshot and pointers as one publication once admitted.
			signal?.throwIfAborted();
			await atomicFile(path, body, "create");
			if (readCheckpointFile(path) !== body) throw new Error("Snapshot integrity failure.");
			if (last && !recover) {
				const backup = pointer(state.task, true);
				readCheckpointFile(backup);
				await atomicFile(backup, last.id);
			}
			await atomicFile(current, id);
			return id;
		});
	}
	const binding = (session: string) => join(folder, hash(["session", label(session)]) + ".binding");
	function bound(session: string) {
		if (!ensure()) return;
		const value = readCheckpointFile(binding(session));
		if (value !== undefined && !digestPattern.test(value)) throw new Error("Invalid binding.");
		return value;
	}
	async function bind(session: string, task: string, expected: string, replace?: string) {
		return lock(taskKey(task), () =>
			lock(hash(["session", label(session)]), async () => {
				const latest = load(task);
				if (!latest || latest.id !== expected || latest.state.closed) throw new Error("Checkpoint changed.");
				const existing = bound(session);
				if (existing !== replace && existing !== taskKey(task))
					throw new Error("Inspect the session and use --replace-binding.");
				await atomicFile(binding(session), taskKey(task));
			}),
		);
	}
	return { load, publish, bind, bound, taskKey, folder };
}
