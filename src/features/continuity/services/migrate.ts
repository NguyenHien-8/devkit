import { randomUUID } from "node:crypto";
import { lstatSync, readdirSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertActiveLocksHeld, DEFAULT_FILE_LOCK_STALE_MS } from "../../../../shared/file-lock.ts";
import type { Core } from "../../../app/devkit.ts";
import { exists } from "../../../infrastructure/storage/storage-transfer.ts";
import { taskRevision } from "../../tasks/domain/task-fields.ts";
import { isValidTaskId, taskIdsEqual } from "../../tasks/domain/task-id.ts";
import { hash, label, type State } from "../domain/checkpoint.ts";
import { context } from "./context.ts";
import {
	checkpointPointers,
	checkpointStore,
	decodeSnapshot,
	privateDirectory,
	readCheckpointFile,
	scopedSuccessor,
	verifiedPrevious,
} from "./store.ts";

export async function migrateCheckpoints(core: Core, agent: string, store?: string, apply = false, expected?: string) {
	const c = await context(core, label(agent));
	const legacy = c.legacy;
	if (!legacy) throw new Error("Migrate the external workspace layout first.");
	const old = checkpointStore(store, c.roots, legacy, agent);
	const target = c.disk.folder;
	return c.guarded(async () => {
		privateDirectory(dirname(target), false);
		if (exists(target)) throw new Error("Checkpoint destination already exists.");
		function collect() {
			if (!old.available()) throw new Error("No verified legacy checkpoint directory.");
			const names = readdirSync(old.folder).sort();
			const files = new Map<string, string>();
			for (const name of names) {
				const path = join(old.folder, name);
				// An abrupt exit can leave an empty lease behind. Never remove it
				// or accept an active, linked, nonempty or unrelated directory.
				if (
					/^[a-f0-9]{64}\.(?:lock|run\.lock(?:\.guard)?)$/.test(name) &&
					names.includes(name.slice(0, 64) + ".current")
				) {
					const stat = lstatSync(path);
					if (stat.isDirectory() && stat.mtimeMs < Date.now() - DEFAULT_FILE_LOCK_STALE_MS && !readdirSync(path).length)
						continue;
				}
				if (!/^[a-f0-9]{64}\.(json|binding|current|previous)$/.test(name))
					throw new Error("Unexpected checkpoint entry or operation in progress.");
				const body = readCheckpointFile(path);
				if (!body) throw new Error("Invalid checkpoint file.");
				files.set(name, body);
			}
			return files;
		}
		const files = collect();
		const snapshots = new Map<string, State>();
		const tasks = new Map<string, string>();
		const output = new Map<string, string>();
		for (const [name, raw] of files) {
			if (!name.endsWith(".json")) continue;
			const id = name.slice(0, 64);
			const state = decodeSnapshot(raw, id, agent);
			if (state.owner !== legacy || state.task !== state.task.trim() || !isValidTaskId(state.task))
				throw new Error("Checkpoint identity or digest mismatch.");
			snapshots.set(id, state);
			tasks.set(old.taskKey(state.task), state.task);
			output.set(join(state.task, name), raw);
		}
		if (!tasks.size) throw new Error("Empty checkpoint selection.");
		for (const state of snapshots.values())
			if (state.parent && snapshots.get(state.parent)?.task !== state.task) throw new Error("Broken checkpoint chain.");
		// A closed or archived Task still owns its history. Only migration may
		// include off-board records. Resume continues to require an active Task.
		async function inputs() {
			const { activeTasks, archivedTasks } = await core.fs.readWorkingCopyTaskLists();
			const records = [...activeTasks, ...archivedTasks];
			const versions: [string, boolean, string][] = [];
			for (const task of tasks.values()) {
				const matches = records.filter((record) => taskIdsEqual(record.id, task));
				const record = matches[0];
				if (matches.length !== 1 || record?.id !== task) throw new Error("Legacy Task identity mismatch.");
				for (const state of snapshots.values())
					if (state.task === task && state.created !== record.createdDate)
						throw new Error("Legacy Task creation mismatch.");
				versions.push([task, activeTasks.includes(record), taskRevision(record)]);
			}
			return versions;
		}
		const versions = await inputs();
		for (const [name, raw] of files) {
			if (name.endsWith(".json")) continue;
			if (name.endsWith(".binding")) {
				if (!tasks.has(raw)) throw new Error("Invalid session binding.");
				output.set(name, raw);
				continue;
			}
			if (!tasks.has(name.slice(0, 64))) throw new Error("Invalid checkpoint pointer.");
		}
		// Resolve exactly the bytes covered by the preview, never a second live reading.
		for (const [key, task] of tasks) {
			const snapshot = (id: string) => {
				const state = snapshots.get(id);
				if (!state || state.task !== task) throw new Error("Invalid checkpoint pointer.");
				return state;
			};
			const raw = files.get(key + ".current");
			if (!raw) throw new Error("Missing current checkpoint pointer.");
			const backup = files.get(key + ".previous");
			if (backup !== undefined) snapshot(backup);
			const pair = checkpointPointers(raw, backup);
			const current = pair.current;
			const previous = verifiedPrevious(pair, snapshot(current).parent);
			// The stage is published by one directory rename. Each scoped successor
			// keeps the original digest as its parent, including the prior snapshot.
			for (const [ptr, original] of [
				["current", current],
				["previous", previous],
			] as const) {
				if (original === null) continue;
				const next = scopedSuccessor(snapshot(original), c.owner);
				const id = hash(next);
				output.set(join(task, id + ".json"), JSON.stringify(next));
				output.set(join(task, ptr), id);
			}
		}
		const revision = hash([c.owner, c.basis, versions, [...files]]);
		if (apply) {
			if (expected !== revision) throw new Error("Preview and supply the matching --expected digest.");
			const base = dirname(target);
			privateDirectory(base, true);
			const stage = join(base, ".pending-" + randomUUID());
			await mkdir(stage, { mode: 0o700 });
			for (const task of tasks.values()) privateDirectory(join(stage, task), true);
			for (const [file, raw] of output) await writeFile(join(stage, file), raw, { flag: "wx", mode: 0o600 });
			for (const [file, raw] of output)
				if (readCheckpointFile(join(stage, file)) !== raw) throw new Error("Checkpoint copy failed.");
			const current = await inputs();
			await c.check();
			privateDirectory(base, false);
			if (exists(target) || revision !== hash([c.owner, c.basis, current, [...collect()]]))
				throw new Error("Checkpoint source or destination changed.");
			assertActiveLocksHeld();
			await rename(stage, target);
		}
		return { revision, tasks: tasks.size, snapshots: snapshots.size, applied: apply };
	});
}
