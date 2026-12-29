import type { Core } from "../../../app/devkit.ts";
import type { ContentStore } from "../../../infrastructure/cache/content-store.ts";
import { getValidStatuses as resolveValidStatuses } from "../../../shared/status.ts";
import { createLaneMilestoneResolver, laneKeyFromMilestone } from "../../milestones/domain/milestone-lanes.ts";
import { canonicalMilestoneId, requireMilestoneId } from "../../milestones/domain/milestone-lifecycle.ts";
import {
	calculateBlockOrdinals,
	calculateNewOrdinal,
	DEFAULT_ORDINAL_STEP,
	resolveOrdinalConflicts,
} from "../domain/reorder.ts";
import { needsCompletionOverride, TaskCompletionConflict } from "../domain/task-completion.ts";
import { AmbiguousTaskIdError, canonicalTaskId, normalizeTaskId } from "../domain/task-path.ts";
import { sortByOrdinal } from "../domain/task-sorting.ts";
import type { Task } from "../types/tasks.ts";

/**
 * A board move rewrites the task file, so a task that belongs to another branch can only be moved
 * from that branch. Returns the reason to report, or null when the task is local and writable.
 */
function crossBranchMoveReason(task: Task, verb: "reordered" | "moved"): string | null {
	if (!task.branch) return null;
	return `Task ${task.id} exists in branch "${task.branch}" and cannot be ${verb} from the current branch. Switch to that branch to modify it.`;
}

/**
 * Normalize the milestone a board move targets. A named lane stores its trimmed name, while the
 * board's no-milestone lane arrives as null or a blank string and clears the field.
 */
function normalizeTargetMilestone(targetMilestone: string | null | undefined): string | undefined {
	if (typeof targetMilestone !== "string") return undefined;
	const trimmed = targetMilestone.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

/** Takes the milestone of a moved task and returns the one it has after the move. */
export type MilestoneAfterDrop = (milestone: string | undefined) => string | undefined;

type SaveBoardChanges = (
	tasks: Task[],
	movedIds: Set<string>,
	milestoneAfterDrop: MilestoneAfterDrop,
	force: boolean | undefined,
	commitMessage: string,
	autoCommit?: boolean,
) => Promise<void>;
export interface ReorderTaskInput {
	taskId: string;
	targetStatus: string;
	force?: boolean;
	orderedTaskIds: string[];
	targetMilestone?: string | null;
	commitMessage?: string;
	autoCommit?: boolean;
	defaultStep?: number;
}
export interface MoveTasksInput {
	taskIds: string[];
	targetStatus: string;
	force?: boolean;
	orderedTaskIds?: string[];
	targetMilestone?: string | null;
	commitMessage?: string;
	autoCommit?: boolean;
	defaultStep?: number;
}
/**
 * Resolve the task ids of a board move against a freshly refreshed content store.
 *
 * Ids are trimmed and de-duplicated by normalized identity while keeping the caller's spelling so
 * messages echo what was asked for. An identity that matches more than one file fails closed with
 * the ambiguity error instead of picking a winner. An id the store does not know comes back as
 * `task: null` with no error, because a gap means different things to different callers.
 *
 * The failure semantics stay with the callers on purpose: {@link reorderTask} raises the first
 * problem and writes all or nothing, while {@link moveTasksToStatus} reports problems per task and
 * moves the tasks that did resolve.
 */
async function resolveTasksForBoardMove(
	core: Core,
	taskIds: readonly string[],
): Promise<{
	store: ContentStore;
	resolutions: Array<{ taskId: string; task: Task | null; ambiguity: AmbiguousTaskIdError | null }>;
}> {
	const requestedIds: string[] = [];
	const seen = new Set<string>();
	for (const rawId of taskIds) {
		const trimmed = String(rawId || "").trim();
		if (!trimmed) continue;
		// Canonical identity collapses cosmetic spellings such as leading zeros, so TASK-1 and
		// TASK-01 cannot both survive and write the same task twice.
		const key = canonicalTaskId(trimmed);
		if (seen.has(key)) continue;
		seen.add(key);
		requestedIds.push(trimmed);
	}

	const store = await core.getContentStore();
	await store.refreshTasks();

	const resolutions = requestedIds.map((taskId) => {
		const resolution = store.resolveTaskForMutation(normalizeTaskId(taskId));
		if (resolution.status === "ambiguous") {
			return { taskId, task: null, ambiguity: new AmbiguousTaskIdError(taskId, resolution.candidates) };
		}
		if (resolution.status !== "found") return { taskId, task: null, ambiguity: null };
		const read = store.resolveTaskForRead(taskId);
		// Use the displayed row even when the move turns out to be a no-op.
		// The write path reads the actual local file again under the lock.
		const task = read.status === "found" ? read.task : resolution.task;
		return { taskId, task, ambiguity: null };
	});

	return { store, resolutions };
}

/**
 * The milestone rule of every board move. The target milestone names the lane of the drop, so only a task from
 * another lane gets it. A task of an archived milestone stands in the lane without a milestone, and a move inside
 * that lane must not clear its milestone. Without a target milestone, every task keeps its own.
 */
async function resolveMilestoneAfterDrop(
	core: Core,
	targetMilestone: string | null | undefined,
): Promise<MilestoneAfterDrop> {
	if (targetMilestone === undefined) return (milestone) => milestone;
	const active = await core.fs.listMilestones();
	const archived = await core.fs.listArchivedMilestones();
	const laneMilestone = createLaneMilestoneResolver(active, archived);
	const laneKeyOf = (milestone: string | undefined) => laneKeyFromMilestone(laneMilestone(milestone));
	// Older lanes can carry a free-text name. A drop by ID must still point to exactly one file.
	const name = normalizeTargetMilestone(targetMilestone);
	const target = name && canonicalMilestoneId(name) ? requireMilestoneId(name, active, archived) : name;
	return (milestone) => (laneKeyOf(milestone) === laneKeyOf(target) ? milestone : target);
}

export async function reorderTask(
	core: Core,
	params: ReorderTaskInput,
	saveBoardChanges: SaveBoardChanges,
): Promise<{ updatedTask: Task; changedTasks: Task[] }> {
	const taskId = normalizeTaskId(String(params.taskId || "").trim());
	const targetStatus = String(params.targetStatus || "").trim();
	const orderedTaskIds = params.orderedTaskIds.map((id) => normalizeTaskId(String(id || "").trim())).filter(Boolean);
	const defaultStep = params.defaultStep ?? DEFAULT_ORDINAL_STEP;

	if (!taskId) throw new Error("taskId is required");
	if (!targetStatus) throw new Error("targetStatus is required");
	if (orderedTaskIds.length === 0) throw new Error("orderedTaskIds must include at least one task");
	if (!orderedTaskIds.includes(taskId)) {
		throw new Error("orderedTaskIds must include the task being moved");
	}

	// A repeated id means the caller sent a corrupt ordering, so reject it rather than let the
	// shared resolver quietly drop it and reorder the column into an order nobody asked for.
	const seen = new Set<string>();
	for (const id of orderedTaskIds) {
		if (seen.has(id)) {
			throw new Error(`Duplicate task id ${id} in orderedTaskIds`);
		}
		seen.add(id);
	}

	const { resolutions } = await resolveTasksForBoardMove(core, orderedTaskIds);
	for (const resolution of resolutions) {
		if (resolution.ambiguity) throw resolution.ambiguity;
	}

	// Tasks that couldn't be loaded (may have been moved/deleted) drop out of the ordering
	const validTasks = resolutions.map((resolution) => resolution.task).filter((t): t is Task => t !== null);

	// Verify the moved task itself exists
	const movedTask = validTasks.find((t) => t.id === taskId);
	if (!movedTask) {
		throw new Error(`Task ${taskId} not found while reordering`);
	}

	// Reject reordering tasks from other branches - they can only be modified in their source branch
	const crossBranchReason = crossBranchMoveReason(movedTask, "reordered");
	if (crossBranchReason) {
		throw new Error(crossBranchReason);
	}

	const milestoneAfterDrop = await resolveMilestoneAfterDrop(core, params.targetMilestone);

	// Calculate target index within the valid tasks list
	const validOrderedIds = orderedTaskIds.filter((id) => validTasks.some((t) => t.id === id));
	const targetIndex = validOrderedIds.indexOf(taskId);

	if (targetIndex === -1) {
		throw new Error("Implementation error: Task found in validTasks but index missing");
	}

	const previousTask = targetIndex > 0 ? validTasks[targetIndex - 1] : null;
	const nextTask = targetIndex < validTasks.length - 1 ? validTasks[targetIndex + 1] : null;

	const { ordinal: newOrdinal, requiresRebalance } = calculateNewOrdinal({
		previous: previousTask,
		next: nextTask,
		defaultStep,
	});

	const updatedMoved: Task = {
		...movedTask,
		status: targetStatus,
		milestone: milestoneAfterDrop(movedTask.milestone),
		ordinal: newOrdinal,
	};

	const tasksInOrder: Task[] = validTasks.map((task, index) => (index === targetIndex ? updatedMoved : task));
	const resolutionUpdates = resolveOrdinalConflicts(tasksInOrder, {
		defaultStep,
		startOrdinal: defaultStep,
		forceSequential: requiresRebalance,
	});

	const updatesMap = new Map<string, Task>();
	for (const update of resolutionUpdates) {
		updatesMap.set(update.id, update);
	}
	if (!updatesMap.has(updatedMoved.id)) {
		updatesMap.set(updatedMoved.id, updatedMoved);
	}

	const originalMap = new Map(validTasks.map((task) => [task.id, task]));
	const changedTasks = Array.from(updatesMap.values()).filter((task) => {
		const original = originalMap.get(task.id);
		if (!original) return true;
		return (
			(original.ordinal ?? null) !== (task.ordinal ?? null) ||
			(original.status ?? "") !== (task.status ?? "") ||
			(original.milestone ?? "") !== (task.milestone ?? "")
		);
	});

	if (changedTasks.length > 0) {
		await saveBoardChanges(
			changedTasks,
			new Set([movedTask.id]),
			milestoneAfterDrop,
			params.force,
			params.commitMessage ?? `Reorder tasks in ${targetStatus}`,
			params.autoCommit,
		);
	}

	const updatedTask = updatesMap.get(taskId) ?? updatedMoved;
	return { updatedTask, changedTasks };
}

/**
 * Move a set of tasks into a status column, reporting problems per task instead of aborting the
 * batch. Without `orderedTaskIds` the moved tasks append to the end of the column. With it, the
 * caller names the column's final order and the moved tasks land exactly there, seeded with
 * block ordinals the way {@link reorderTask} places a single task.
 */
export async function moveTasksToStatus(
	core: Core,
	params: MoveTasksInput,
	saveBoardChanges: SaveBoardChanges,
): Promise<{ movedTasks: Task[]; changedTasks: Task[]; failures: Array<{ taskId: string; reason: string }> }> {
	const targetStatus = String(params.targetStatus || "").trim();
	if (!targetStatus) throw new Error("targetStatus is required");
	const defaultStep = params.defaultStep ?? DEFAULT_ORDINAL_STEP;

	const { store, resolutions } = await resolveTasksForBoardMove(core, params.taskIds);
	if (resolutions.length === 0) throw new Error("taskIds must include at least one task");

	const failures: Array<{ taskId: string; reason: string }> = [];
	const tasksToMove: Task[] = [];
	const statuses = await resolveValidStatuses(core);
	for (const { taskId, task, ambiguity } of resolutions) {
		if (ambiguity) {
			failures.push({ taskId, reason: ambiguity.message });
			continue;
		}
		if (!task) {
			failures.push({ taskId, reason: `Task ${taskId} not found.` });
			continue;
		}
		const crossBranchReason = crossBranchMoveReason(task, "moved");
		if (crossBranchReason) {
			failures.push({ taskId, reason: crossBranchReason });
			continue;
		}
		if (params.force !== true && needsCompletionOverride(task, targetStatus, statuses, task.status)) {
			failures.push({ taskId, reason: new TaskCompletionConflict(task, targetStatus).message });
			continue;
		}
		tasksToMove.push(task);
	}

	if (tasksToMove.length === 0) {
		return { movedTasks: [], changedTasks: [], failures };
	}

	const milestoneAfterDrop = await resolveMilestoneAfterDrop(core, params.targetMilestone);

	const movedIds = new Set(tasksToMove.map((task) => task.id));
	const applyMove = (task: Task): Task => ({
		...task,
		status: targetStatus,
		milestone: milestoneAfterDrop(task.milestone),
	});

	let movedTasks: Task[];
	let changedTasks: Task[];

	if (params.orderedTaskIds) {
		// The caller names the target column's final order, so the moved tasks land exactly where
		// the board previewed them instead of appending to the end.
		const seenOrdered = new Set<string>();
		for (const id of params.orderedTaskIds) {
			const key = canonicalTaskId(id);
			if (seenOrdered.has(key)) throw new Error(`Duplicate task ID in orderedTaskIds: ${id}`);
			seenOrdered.add(key);
		}
		for (const task of tasksToMove) {
			if (!seenOrdered.has(canonicalTaskId(task.id))) {
				throw new Error("orderedTaskIds must include every task being moved");
			}
		}

		const movedByKey = new Map(tasksToMove.map((task) => [canonicalTaskId(task.id), task]));
		// A task that failed to resolve is not moving, so it keeps its place and stays out of the
		// target column's ordering.
		const failedKeys = new Set(failures.map((failure) => canonicalTaskId(failure.taskId)));
		const rows: Array<{ task: Task; moved: boolean }> = [];
		for (const id of params.orderedTaskIds) {
			const key = canonicalTaskId(id);
			if (failedKeys.has(key)) continue;
			const movedTask = movedByKey.get(key);
			if (movedTask) {
				rows.push({ task: movedTask, moved: true });
				continue;
			}
			const resolution = store.resolveTaskForMutation(key);
			if (resolution.status === "ambiguous") throw new AmbiguousTaskIdError(id, resolution.candidates);
			// Tasks that couldn't be loaded (may have been moved/deleted) drop out of the ordering
			if (resolution.status === "found") rows.push({ task: resolution.task, moved: false });
		}

		// Seed each run of moved tasks with block ordinals between its unmoved neighbors, exactly
		// as a single-task reorder seeds its midpoint, then let conflict resolution settle the rest.
		let requiresRebalance = false;
		const tasksInOrder: Task[] = [];
		for (let index = 0; index < rows.length; ) {
			const row = rows[index];
			if (!row) break;
			if (!row.moved) {
				tasksInOrder.push(row.task);
				index += 1;
				continue;
			}
			let runEnd = index;
			while (runEnd < rows.length && rows[runEnd]?.moved) runEnd += 1;
			const block = calculateBlockOrdinals({
				previous: index > 0 ? (rows[index - 1]?.task ?? null) : null,
				next: rows[runEnd]?.task ?? null,
				count: runEnd - index,
				defaultStep,
			});
			requiresRebalance = requiresRebalance || block.requiresRebalance;
			for (let offset = index; offset < runEnd; offset += 1) {
				const movedRow = rows[offset];
				if (!movedRow) continue;
				tasksInOrder.push({ ...applyMove(movedRow.task), ordinal: block.ordinals[offset - index] });
			}
			index = runEnd;
		}

		const resolutionUpdates = resolveOrdinalConflicts(tasksInOrder, {
			defaultStep,
			startOrdinal: defaultStep,
			forceSequential: requiresRebalance,
		});
		const updatesMap = new Map(tasksInOrder.map((task) => [task.id, task]));
		for (const update of resolutionUpdates) {
			updatesMap.set(update.id, update);
		}

		const originalMap = new Map([
			...rows.map(({ task }) => [task.id, task] as const),
			...tasksToMove.map((task) => [task.id, task] as const),
		]);
		movedTasks = tasksToMove.map((task) => updatesMap.get(task.id) ?? applyMove(task));
		changedTasks = Array.from(updatesMap.values()).filter((task) => {
			const original = originalMap.get(task.id);
			if (!original) return true;
			return (
				(original.status ?? "") !== (task.status ?? "") ||
				(original.ordinal ?? null) !== (task.ordinal ?? null) ||
				(original.milestone ?? "") !== (task.milestone ?? "")
			);
		});
	} else {
		// A single status edit keeps its ordinal. Cards dragged together into another lane
		// arrive as a block even when they stay in the same status.
		const inTargetLane = (task: Task): boolean => milestoneAfterDrop(task.milestone) === task.milestone;
		const stayingIds = new Set(
			tasksToMove
				.filter((task) => task.status === targetStatus && (tasksToMove.length === 1 || inTargetLane(task)))
				.map((task) => task.id),
		);
		const arriving = tasksToMove.filter((task) => !stayingIds.has(task.id));

		if (arriving.length === 0) {
			movedTasks = tasksToMove.map((task) => applyMove(task));
			changedTasks = movedTasks.filter((task, index) => {
				const original = tasksToMove[index];
				if (!original) return true;
				return original.status !== task.status || (original.milestone ?? "") !== (task.milestone ?? "");
			});
		} else {
			// Ordinal-less column tasks render after ordinal-bearing ones, so they get materialized
			// ordinals rather than letting the appended tasks slot in above them, and a non-finite
			// ordinal from a corrupt file counts as missing instead of poisoning the column.
			// A named lane scopes the ordering to that lane: a drop into Milestone A must not
			// renumber cards that only share the status in other lanes. Staying tasks remain in
			// scope regardless, because a named lane still has to be applied to them.
			const sanitizeOrdinal = (task: Task): Task =>
				task.ordinal === undefined || Number.isFinite(task.ordinal) ? task : { ...task, ordinal: undefined };
			const columnTasks = sortByOrdinal(
				store
					.getTasks({ status: targetStatus })
					.filter((task) => (stayingIds.has(task.id) ? true : !movedIds.has(task.id) && inTargetLane(task)))
					.map(sanitizeOrdinal),
			);
			const tasksInOrder: Task[] = [
				...columnTasks.map((task) => (stayingIds.has(task.id) ? applyMove(task) : task)),
				...arriving.map((task) => ({ ...applyMove(task), ordinal: undefined })),
			];
			const resolutionUpdates = resolveOrdinalConflicts(tasksInOrder, { defaultStep, startOrdinal: defaultStep });
			const updatesMap = new Map(tasksInOrder.map((task) => [task.id, task]));
			for (const update of resolutionUpdates) {
				updatesMap.set(update.id, update);
			}

			const originalMap = new Map([
				...store.getTasks({ status: targetStatus }).map((task) => [task.id, task] as const),
				...tasksToMove.map((task) => [task.id, task] as const),
			]);
			movedTasks = tasksToMove.map((task) => updatesMap.get(task.id) ?? applyMove(task));
			changedTasks = Array.from(updatesMap.values()).filter((task) => {
				const original = originalMap.get(task.id);
				if (!original) return true;
				return (
					(original.status ?? "") !== (task.status ?? "") ||
					(original.ordinal ?? null) !== (task.ordinal ?? null) ||
					(original.milestone ?? "") !== (task.milestone ?? "")
				);
			});
		}
	}

	// A cross-branch card can constrain the ordering, but writing it here would create a local
	// copy of a task the board treats as read-only. It keeps its file untouched on its own branch.
	changedTasks = changedTasks.filter((task) => !task.branch);

	if (changedTasks.length > 0) {
		await saveBoardChanges(
			changedTasks,
			movedIds,
			milestoneAfterDrop,
			params.force,
			params.commitMessage ?? `Move ${changedTasks.length} tasks to ${targetStatus}`,
			params.autoCommit,
		);
	}

	return { movedTasks, changedTasks, failures };
}
