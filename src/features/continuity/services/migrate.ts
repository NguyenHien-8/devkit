import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertActiveLocksHeld } from "../../../../shared/file-lock.ts";
import type { Core } from "../../../app/devkit.ts";
import { exists } from "../../../infrastructure/storage/storage-transfer.ts";
import { taskRevision } from "../../tasks/domain/task-fields.ts";
import { isValidTaskId, taskIdsEqual } from "../../tasks/domain/task-id.ts";
import { hash, label, type State, validate } from "../domain/checkpoint.ts";
import { context } from "./context.ts";
import { checkpointStore, privateDirectory, readCheckpointFile } from "./store.ts";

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
			if (!privateDirectory(dirname(old.folder), false) || !privateDirectory(old.folder, false))
				throw new Error("No verified legacy checkpoint directory.");
			const names = readdirSync(old.folder).sort();
			return new Map(
				names.map((name) => {
					if (!/^[a-f0-9]{64}\.(json|binding|current|previous)$/.test(name))
						throw new Error("Unexpected checkpoint entry or operation in progress.");
					const body = readCheckpointFile(join(old.folder, name));
					if (!body) throw new Error("Invalid checkpoint file.");
					return [name, body] as const;
				}),
			);
		}
		const files = collect();
		const snapshots = new Map<string, State>();
		const tasks = new Map<string, string>();
		const output = new Map<string, string>();
		for (const [name, raw] of files) {
			if (!name.endsWith(".json")) continue;
			const state: State = JSON.parse(raw);
			validate(state);
			if (
				state.owner !== legacy ||
				state.agent !== agent ||
				hash(state) + ".json" !== name ||
				JSON.stringify(state) !== raw ||
				state.task !== state.task.trim() ||
				!isValidTaskId(state.task)
			)
				throw new Error("Checkpoint identity or digest mismatch.");
			snapshots.set(hash(state), state);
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
				const head = old.load(task);
				if (matches.length !== 1 || record?.id !== task || !head) throw new Error("Legacy Task identity mismatch.");
				for (const state of snapshots.values())
					if (state.task === task && state.created !== record.createdDate)
						throw new Error("Legacy Task creation mismatch.");
				const previous = old.load(task, true);
				if ((previous?.id ?? null) !== head.state.parent) throw new Error("Invalid previous checkpoint pointer.");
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
			const [key, ptr] = name.split(".");
			const state = snapshots.get(raw);
			if (!key || !ptr || !state || state.task !== tasks.get(key)) throw new Error("Invalid checkpoint pointer.");
			// Append a scoped successor. Preserve every historical snapshot byte for byte.
			const next: State = { ...state, parent: raw, owner: c.owner, review: undefined, mount: undefined };
			validate(next);
			const id = hash(next);
			output.set(join(state.task, id + ".json"), JSON.stringify(next));
			output.set(join(state.task, ptr), id);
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
