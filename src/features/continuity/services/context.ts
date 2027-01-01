import { join, relative } from "node:path";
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
import { pinOwner, registry, scopeIdentity, withScopeLocks } from "../../../infrastructure/storage/scope-registry.ts";
import { isInitialStatus, isTerminalStatus } from "../../../shared/terminal-status.ts";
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
	const basis = physical();
	const workspace = ownerPin && registry(ownerPin.root);
	const managed = workspace?.version === 2 ? data : undefined;
	const stable = ownerPin && workspace?.id ? hash(["workspace", workspace.id, ownerPin.id]) : undefined;
	const owner = managed && stable ? stable : basis;
	async function guarded<T>(fn: (signal: AbortSignal) => Promise<T>, signal = new AbortController().signal) {
		if (!ownerPin) return fn(signal);
		// Like the execution lock, an owner lock may reject before the child has
		// exited. Cancel first and keep the operation alive until it has drained.
		const lost = new AbortController();
		let pending: Promise<T> | undefined;
		try {
			return await withScopeLocks(
				ownerPin.root,
				[ownerPin.id],
				async () => {
					await check();
					lost.signal.throwIfAborted();
					pending = fn(AbortSignal.any([signal, lost.signal]));
					return pending;
				},
				undefined,
				(error) => lost.abort(error),
			);
		} finally {
			if (lost.signal.aborted) await pending?.catch(() => undefined);
		}
	}
	async function check() {
		await assertActiveDataRoot(data);
		ownerPin?.check();
		if (physical() !== basis || (source && directory(scanSource(data)) !== source))
			throw new Error("Scope changed. Reopen the project.");
	}
	await check();
	const roots = [ownerPin?.root ?? data, data, ...(source ? [source] : [])];
	const disk = checkpointStore(store, roots, owner, agent, managed);
	// Format 1 used absolute owner paths but retained the same directory identities.
	function legacyFingerprint() {
		if (!managed || !ownerPin || !workspace?.legacyPins) return;
		const stamp = workspace.legacyPins[ownerPin.id];
		if (typeof stamp !== "string") return;
		const [rootId, workspaceId, dataId, original] = JSON.parse(stamp);
		if (
			rootId !== directoryIdentity(ownerPin.root) ||
			workspaceId !== workspace.id ||
			dataId !== directoryIdentity(data) ||
			(binding ? original?.id !== binding.id || original.workspace !== ownerPin.root : original !== null)
		)
			return;
		const old = central ? data : join(ownerPin.root, binding ? "projects" : "scopes", ownerPin.id);
		const [identity, folder, records] = scopeIdentity(data);
		if (typeof folder !== "string") throw new Error("No records directory.");
		return hash([
			old,
			[identity, join(old, relative(data, folder)), records],
			original?.source ?? null,
			original?.identity ?? null,
			original?.generation,
			stamp,
		]);
	}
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
		const config = await core.fs.loadConfig({ useCache: false });
		if (!config) throw new Error("Missing project configuration.");
		const index = await core.loadWorkingCopyTaskIndex();
		for (const task of index.getTasks(false)) {
			if (index.resolveForMutation(task.id).status !== "found") continue;
			if (key && disk.taskKey(task.id) !== key) continue;
			const active = !isInitialStatus(task.status, config.statuses) && !isTerminalStatus(task.status, config.statuses);
			try {
				const last = disk.load(task.id);
				if (last && last.state.created !== task.createdDate) {
					items.push({ task: task.id, state: "identity-mismatch", damaged: true });
				} else if (active && last?.state.closed) {
					items.push({ task: task.id, state: "reopened", id: last.id, closed: true });
				} else if (last) {
					items.push({
						task: task.id,
						id: last.id,
						at: last.state.at,
						closed: last.state.closed,
						state: last.state.closed ? "closed" : "open",
					});
				} else if (active) {
					items.push({ task: task.id, state: "uncheckpointed" });
				}
			} catch {
				items.push({ task: task.id, state: "damaged", damaged: true });
			}
		}
		await check();
		return items;
	}
	return {
		core,
		owner,
		source,
		agent,
		disk,
		current,
		check,
		publish,
		discover,
		guarded,
		roots,
		legacy: legacyFingerprint(),
		basis: managed ? basis : undefined,
	};
}
export type Context = Awaited<ReturnType<typeof context>>;
