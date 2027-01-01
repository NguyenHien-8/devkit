import {
	directory,
	directoryIdentity,
	externalWorkspace,
	scanSource,
	scopeWorkspace,
	sourceBinding,
} from "../../../../shared/external-storage.ts";
import type { Core } from "../../../app/devkit.ts";
import { taskAcceptanceCriteria, taskDefinitionOfDone } from "../../../infrastructure/markdown/task-body.ts";
import { assertActiveDataRoot } from "../../../infrastructure/storage/find-devkit-root.ts";
import { pinOwner, scopeIdentity } from "../../../infrastructure/storage/scope-registry.ts";
import { isTerminalStatus } from "../../../shared/terminal-status.ts";
import { taskRevision } from "../../tasks/domain/task-fields.ts";
import { isValidTaskId } from "../../tasks/domain/task-id.ts";
import { hash, label, type State } from "../domain/checkpoint.ts";
import { checkpointStore } from "./store.ts";

export async function context(core: Core, agent: string, store?: string) {
	const data = directory(core.fs.rootDir);
	const central = externalWorkspace(data);
	const ownerPin = pinOwner(data, central);
	const source = central || scopeWorkspace(data) ? null : directory(scanSource(data));
	const binding = sourceBinding(data);
	const physical = () =>
		hash([
			data,
			scopeIdentity(data),
			source,
			source && directoryIdentity(source),
			binding?.generation,
			ownerPin?.stamp,
		]);
	const owner = physical();
	async function check() {
		await assertActiveDataRoot(data);
		ownerPin?.check();
		if (physical() !== owner || (source && directory(scanSource(data)) !== source))
			throw new Error("Scope changed. Reopen the project.");
	}
	await check();
	const disk = checkpointStore(store, [ownerPin?.root ?? data, data, ...(source ? [source] : [])], owner, agent);
	async function current(id: string) {
		await check();
		if (!isValidTaskId(id)) throw new Error("Invalid Task ID.");
		const task = await core.fs.loadTask(id);
		if (!task || task.id !== id) throw new Error("Use an exact unambiguous active Task ID from this owner.");
		const config = await core.fs.loadConfig({ useCache: false });
		if (!config) throw new Error("Missing project configuration.");
		const unchecked = (items: ReturnType<typeof taskAcceptanceCriteria>) =>
			items.filter((item) => !item.checked).map((item) => item.index);
		return {
			task,
			revision: taskRevision(task),
			done: isTerminalStatus(task.status, config.statuses),
			ac: unchecked(taskAcceptanceCriteria(task)),
			dod: unchecked(taskDefinitionOfDone(task)),
		};
	}
	async function publish(state: State, recover = false, observedRevision = state.revision, signal?: AbortSignal) {
		const { task } = await current(state.task);
		return core.fs.withTaskLock(task, async () => {
			const latest = await current(task.id);
			if (latest.revision !== observedRevision || latest.task.createdDate !== state.created)
				throw new Error("Task changed during checkpoint.");
			await check();
			return disk.publish(state, state.parent ?? undefined, recover, signal);
		});
	}
	async function discover(session?: string) {
		const key = session ? disk.bound(label(session)) : undefined;
		if (session && !key) throw new Error("No binding for this session.");
		const items = [];
		const index = await core.loadWorkingCopyTaskIndex();
		for (const task of index.getTasks(false)) {
			if (index.resolveForMutation(task.id).status !== "found") continue;
			if (key && disk.taskKey(task.id) !== key) continue;
			try {
				const last = disk.load(task.id);
				if (last && last.state.created === task.createdDate)
					items.push({ task: task.id, id: last.id, at: last.state.at, closed: last.state.closed });
			} catch {
				items.push({ task: task.id, damaged: true });
			}
		}
		await check();
		return items;
	}
	return { core, owner, source, agent, disk, current, check, publish, discover };
}
export type Context = Awaited<ReturnType<typeof context>>;
