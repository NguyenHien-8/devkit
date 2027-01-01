import { lstatSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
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

function manifest(current: string, previous: string | null, legacyPrevious?: string) {
	// An upgraded store retains the old backup file. Pin its identity so that
	// migration can distinguish it from a substituted or unexpected pointer.
	const pair = { version: 1, current, previous, legacyPrevious };
	return JSON.stringify({ ...pair, checksum: hash(pair) });
}

export function scopedSuccessor(state: State, owner: string): State {
	const next = { ...state, parent: hash(state), owner, review: undefined, mount: undefined };
	validate(next);
	return next;
}

export function decodeSnapshot(content: string, id: string, agent: string): State {
	const state: State = JSON.parse(content);
	validate(state);
	if (content !== JSON.stringify(state) || hash(state) !== id || state.agent !== agent)
		throw new Error("Checkpoint identity or digest mismatch.");
	return state;
}

type Pointers = { current: string; previous: string | null; legacy: boolean };

export function checkpointPointers(raw: string, backup: string | undefined): Pointers {
	if (backup !== undefined && !digestPattern.test(backup)) throw new Error("Invalid previous checkpoint pointer.");
	if (!digestPattern.test(raw)) {
		const { current, previous } = JSON.parse(raw);
		if (
			typeof current !== "string" ||
			!digestPattern.test(current) ||
			(previous !== null && (typeof previous !== "string" || !digestPattern.test(previous))) ||
			previous === current ||
			raw !== manifest(current, previous, backup)
		)
			throw new Error("Invalid checkpoint manifest or previous pointer.");
		return { current, previous, legacy: false };
	}
	return { current: raw, previous: backup ?? null, legacy: true };
}

// Only a duplicate legacy pair identifies the old write gap. Keep the published
// head and derive its predecessor, never a newer uncommitted child.
export function verifiedPrevious(pair: Pointers, parent: string | null) {
	if (pair.legacy && pair.previous === pair.current) return parent;
	if (pair.previous !== parent) throw new Error("Invalid previous checkpoint pointer.");
	return parent;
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
	function snapshot(task: string, id: string, expectedOwner: string | null = owner) {
		if (typeof id !== "string" || !digestPattern.test(id)) throw new Error();
		const content = readCheckpointFile(join(taskFolder(task), id + ".json"));
		if (!content) throw new Error();
		const state = decodeSnapshot(content, id, agent);
		if (state.task !== task || (expectedOwner !== null && state.owner !== expectedOwner)) throw new Error();
		return state;
	}
	function predecessor(task: string, head: State) {
		if (!managed || head.mount !== undefined || !head.parent) return head.parent;
		// Migration wraps each original independently. Only an exact scoped copy
		// can bridge to the old history, and callers may only load scoped IDs.
		const original = snapshot(task, head.parent, null);
		if (original.owner === owner) return head.parent;
		if (hash(scopedSuccessor(original, owner)) !== hash(head)) throw new Error();
		if (!original.parent) return null;
		const prior = snapshot(task, original.parent, original.owner);
		if (prior.created !== head.created) throw new Error();
		return hash(scopedSuccessor(prior, owner));
	}
	// Consult history only when the commit record itself is absent or damaged.
	// A leftover backup from before an upgrade must never rewind several saves.
	function history(task: string, created: string) {
		const parents = new Map<string, string | null>();
		const location = taskFolder(task);
		for (const name of readdirSync(location)) {
			if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
			const id = name.slice(0, 64);
			const body = readCheckpointFile(join(location, name));
			if (!body) throw new Error("Missing checkpoint history.");
			const state = decodeSnapshot(body, id, agent);
			if (state.task !== task) continue;
			if (state.owner !== owner || state.created !== created) throw new Error("Checkpoint history identity changed.");
			parents.set(id, state.parent);
		}
		return parents;
	}
	function legacyBackup(task: string, id: string) {
		const state = snapshot(task, id);
		const parents = history(task, state.created);
		// Every snapshot except one must be on the backup's own ancestry.
		// The sole remainder must be its direct child. Never infer a new head.
		let cursor: string | null = id;
		while (cursor !== null) {
			const parent = parents.get(cursor);
			if (parent === undefined) throw new Error();
			parents.delete(cursor);
			cursor = parent;
		}
		if (parents.size !== 1 || parents.values().next().value !== id) throw new Error();
		return { id, state };
	}
	function load(task: string, previous = false) {
		if (!ensure()) return;
		try {
			const raw = readCheckpointFile(pointer(task));
			const backup = readCheckpointFile(pointer(task, true));
			if (raw === undefined && backup === undefined) return;
			if (raw === undefined || (!digestPattern.test(raw) && !raw.trimStart().startsWith("{"))) {
				if (!previous || !backup) throw new Error();
				return legacyBackup(task, backup);
			}
			const pair = checkpointPointers(raw, backup);
			let head: State | undefined;
			try {
				head = snapshot(task, pair.current);
			} catch (error) {
				// Explicit recovery can read a verified backup when the head body is damaged.
				if (!previous) throw error;
			}
			const prior = head ? verifiedPrevious(pair, pair.legacy ? predecessor(task, head) : head.parent) : pair.previous;
			if (!previous && head) return { id: pair.current, state: head };
			if (prior === null) return;
			const state = snapshot(task, prior);
			if (head && head.created !== state.created) throw new Error();
			return { id: prior, state };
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
			if (!last && [...history(state.task, state.created).values()].some((parent) => parent !== null))
				throw new Error("Checkpoint integrity failure. Missing current pointer.");
			const id = hash(state);
			const path = join(location, id + ".json");
			const body = JSON.stringify(state);
			if (Buffer.byteLength(body) > 128 * 1024) throw new Error("Checkpoint too large.");
			const pointers = manifest(id, state.parent, readCheckpointFile(pointer(state.task, true)));
			// The immutable body is unreachable until this single manifest replacement.
			signal?.throwIfAborted();
			if (readCheckpointFile(path) === undefined) await atomicFile(path, body, "create");
			if (readCheckpointFile(path) !== body) throw new Error("Snapshot integrity failure.");
			await atomicFile(current, pointers);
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
	return { load, publish, bind, bound, taskKey, folder, available: () => ensure() };
}
