import { isAbsolute } from "node:path";
import { type Core, formatCleanupResult, RecordRefusedError, type TaskEditResult } from "../../../app/devkit.ts";
import { isCreateLockError, isTaskLockError } from "../../../infrastructure/storage/record-locks.ts";
import { isAmbiguousIdError } from "../../../shared/entity-id.ts";
import { RecordChangedError } from "../../../shared/revision.ts";
import { readTaskReferences } from "../../architecture/domain/groma-references.ts";
import { completionConflict, readMovedState, recordChangedResponse } from "../../records/api/record-responses.ts";
import { ChangeNotCommittedError } from "../../records/domain/content-changes.ts";
import { readMutationDemotionCause } from "../../records/domain/mutation-state.ts";
import {
	findParentTask,
	parentNotFoundMessage,
	parseTaskListQuery,
	readTaskList,
} from "../../records/services/project-list-queries.ts";
import { listOptions } from "../../search/api/routes.ts";
import { isDraftId } from "../../settings/domain/prefix-config.ts";
import { StatusCommandConflict } from "../domain/status-callback.ts";
import { TaskCompletionConflict } from "../domain/task-completion.ts";
import { loadTaskDetail } from "../domain/task-detail.ts";
import { TaskAssignmentConflict } from "../domain/task-fields.ts";
import { isValidTaskId } from "../domain/task-id.ts";
import { normalizeTaskCreatePayload, normalizeTaskUpdatePayload } from "../domain/task-lifecycle.ts";
import {
	isAmbiguousTaskIdError,
	LOCAL_TASK_LOOKUP_HINT,
	taskNotFoundMessage,
	UnreadableTaskFileError,
} from "../domain/task-path.ts";
import type { Task } from "../types/tasks.ts";
import { duplicateGroupRows, taskRow } from "./task-rows.ts";

/**
 * Lookups stay local on every surface, but the CLI's hint ends by telling the reader to open
 * 'devkit browser' - nonsensical once the rejected save already happened there. Same fact,
 * addressed to a reader who is already in the browser.
 */
const WEB_TASK_LOOKUP_HINT =
	"Task lookups read only the local working copy; a task that exists only on another branch cannot be referenced yet.";

function formatErrorForWeb(message: string): string {
	return message.replace(LOCAL_TASK_LOOKUP_HINT, WEB_TASK_LOOKUP_HINT);
}

// A string names a lane, null clears the milestone and an absent value keeps it.
function readTargetMilestone(value: unknown): string | null | undefined {
	return typeof value === "string" || value === null ? value : undefined;
}

export function taskRoutes(
	core: Core,
	servicesInitialized: () => boolean,
	ensureServicesReady: () => Promise<void>,
	broadcastDataUpdated: () => void,
) {
	async function handleListTasks(req: Request): Promise<Response> {
		let refreshCrossBranch = servicesInitialized();
		await ensureServicesReady();
		const params = new URL(req.url).searchParams;
		const state = params.get("state");
		if (state && !["active", "completed", "archived"].includes(state)) {
			return Response.json(
				{ error: "Invalid state filter. Valid values are: active, completed, archived" },
				{ status: 400 },
			);
		}
		try {
			const query = await parseTaskListQuery(core, {
				...listOptions(params),
				assignee: params.get("assignee") ?? undefined,
				parent: params.get("parent") ?? undefined,
				milestone: params.get("milestone") ?? undefined,
				specification: params.get("specification") ?? undefined,
				type: params.getAll("type"),
				search: params.get("search") ?? undefined,
				completed: state === "completed",
				archived: state === "archived",
			});
			let parentId: string | undefined;
			if (query.parent) {
				try {
					parentId = await findParentTask(core, query.parent, refreshCrossBranch);
				} catch (error) {
					if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 409 });
					throw error;
				}
				if (!parentId) return Response.json({ error: parentNotFoundMessage(query.parent) }, { status: 404 });
				refreshCrossBranch = false;
			}
			const tasks = await readTaskList(core, query, parentId, {
				includeCrossBranch: params.get("crossBranch") !== "false",
				refreshCrossBranch,
			});
			return Response.json(tasks.map(taskRow));
		} catch (error) {
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			throw error;
		}
	}

	/** The board already follows a live store. A broadcast reads that snapshot without starting another disk scan.
	 * The library includes branch records. Read it separately so a task edit cannot make us load every document. */
	async function handleCreateTask(req: Request): Promise<Response> {
		const payload = await req.json();
		const normalized = normalizeTaskCreatePayload(payload);
		if (!normalized.ok) {
			return Response.json({ error: normalized.error }, { status: 400 });
		}

		try {
			const { task: createdTask } = await core.createTaskFromInput(normalized.input);
			return Response.json(createdTask, { status: 201 });
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (isCreateLockError(error)) {
				const message = error instanceof Error ? error.message : "Failed to create task";
				return Response.json({ error: message }, { status: 409 });
			}
			const message = formatErrorForWeb(error instanceof Error ? error.message : "Failed to create task");
			return Response.json({ error: message }, { status: 400 });
		}
	}

	/**
	 * Resolve the one task a detail read is about, or the response that explains why it could not be
	 * resolved. Shared so every detail endpoint fails closed on an ambiguous ID the same way.
	 */
	async function resolveDetailTask(taskId: string): Promise<{ task: Task; isDraft: boolean } | Response> {
		if (!isValidTaskId(taskId)) return Response.json({ error: `Invalid task ID: ${taskId}` }, { status: 400 });
		if (isDraftId(taskId)) {
			try {
				const draft = (await core.fs.loadDraft(taskId)) ?? (await core.fs.loadArchivedDraft(taskId));
				if (draft) return { task: draft, isDraft: true };
				const config = await core.fs.loadConfig();
				if ((config?.prefixes?.task ?? "").trim().toLowerCase() !== "draft") {
					return Response.json({ error: `Task ${taskId} not found` }, { status: 404 });
				}
			} catch (error) {
				if (isAmbiguousIdError(error)) {
					return Response.json({ error: error.message }, { status: 409 });
				}
				throw error;
			}
		}
		let resolvedTask: Task | null;
		try {
			resolvedTask = await core.getTask(taskId);
		} catch (error) {
			if (error instanceof UnreadableTaskFileError) {
				return Response.json({ error: error.message }, { status: 500 });
			}
			if (!isAmbiguousTaskIdError(error)) throw error;
			const message = error.candidates.some((candidate) => !isAbsolute(candidate))
				? `Task ID ${taskId} is ambiguous. Repair duplicate task IDs before opening it.`
				: error.message;
			return Response.json({ error: message }, { status: 409 });
		}
		return resolvedTask
			? { task: resolvedTask, isDraft: false }
			: Response.json({ error: `Task ${taskId} not found` }, { status: 404 });
	}

	/**
	 * One task as the browser shows it: the record plus what is derived from it, such as the dependency graph, the
	 * record state and the kind of each reference. A read and a save both answer with it, so a saved task keeps
	 * those fields. Without `isDraft`, the Draft status says whether the task is a draft.
	 */
	async function taskDetail(task: Task, isDraft?: boolean) {
		await ensureServicesReady();
		const [detail, resolvedReferences] = await Promise.all([
			loadTaskDetail(core, task, { includeCrossBranch: true, isDraft }),
			readTaskReferences(core.fs, task.references ?? []),
		]);
		return { ...detail, recordState: core.taskRecordState(task), resolvedReferences };
	}

	async function handleGetTask(taskId: string): Promise<Response> {
		const resolved = await resolveDetailTask(taskId);
		if (resolved instanceof Response) return resolved;
		return Response.json(await taskDetail(resolved.task, resolved.isDraft));
	}

	async function handleUpdateTask(req: Request, taskId: string): Promise<Response> {
		const updates = await req.json();
		const normalized = normalizeTaskUpdatePayload(updates);
		if (!normalized.ok) {
			return Response.json({ error: normalized.error }, { status: 400 });
		}

		let result: TaskEditResult;
		try {
			result = await core.editTaskOrDraft(taskId, normalized.input);
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (error instanceof StatusCommandConflict) {
				return Response.json(
					{ error: error.message, code: "STATUS_COMMAND", revision: error.revision },
					{ status: 409 },
				);
			}
			if (error instanceof TaskAssignmentConflict) {
				return Response.json({ error: error.prompt, code: "TASK_ASSIGNED", revision: error.revision }, { status: 409 });
			}
			if (error instanceof RecordChangedError) return recordChangedResponse(error);
			const message = formatErrorForWeb(error instanceof Error ? error.message : "Failed to update task");
			// Editing a task into the Draft status demotes it, so the same "already moved" report the
			// demote endpoint makes applies here: refresh, and do not invite a retry.
			const demotionState = readMovedState(error, "demotionState");
			if (demotionState) {
				broadcastDataUpdated();
				const demotionFailureCause = readMutationDemotionCause(error);
				return Response.json(
					{ error: message, demotionState, ...(demotionFailureCause ? { demotionFailureCause } : {}) },
					{ status: 500 },
				);
			}
			const conflict = isAmbiguousIdError(error) || isAmbiguousTaskIdError(error) || isTaskLockError(error);
			return Response.json({ error: message }, { status: conflict ? 409 : 400 });
		}
		// Built after the save, so a failed read is never reported as a rejected change. Every saved draft has the
		// Draft status: a draft edit keeps it, promotion replaces it and demotion sets it.
		const { task, ...report } = result;
		if (report.newId) broadcastDataUpdated();
		return Response.json({ ...(await taskDetail(task)), ...(report.newId ? { linkChanges: report } : {}) });
	}

	async function handleArchiveChange(taskId: string, action: "archive" | "restore"): Promise<Response> {
		const archive = action === "archive";
		try {
			const moved = isDraftId(taskId)
				? await (archive ? core.archiveDraft(taskId) : core.restoreDraft(taskId))
				: await (archive ? core.archiveTask(taskId) : core.restoreTask(taskId));
			if (!moved) return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			broadcastDataUpdated();
			return Response.json({ success: true });
		} catch (error) {
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			// A commit can fail after the move. Refresh clients and report the completed step.
			const key = archive ? "archiveState" : "restoreState";
			const state = readMovedState(error, key);
			if (state) {
				broadcastDataUpdated();
				const message = error instanceof Error ? error.message : `Failed to ${action} task`;
				console.error(archive ? "Error archiving task after it moved:" : "Error restoring task after it moved:", error);
				return Response.json({ error: message, [key]: state }, { status: 500 });
			}
			if (
				isAmbiguousIdError(error) ||
				isAmbiguousTaskIdError(error) ||
				(!archive && isCreateLockError(error)) ||
				isTaskLockError(error)
			) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (archive) throw error;
			const message = error instanceof Error ? error.message : "Failed to restore task";
			console.error("Error restoring task:", error);
			return Response.json({ error: message }, { status: 500 });
		}
	}

	async function handleDeleteTask(taskId: string, req?: Request): Promise<Response> {
		try {
			if (isDraftId(taskId)) {
				const { success, cleanedRecordIds, notCleaned } = await core.deleteDraft(taskId);
				if (!success) {
					return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
				}
				broadcastDataUpdated();
				return Response.json({ success: true, cleanedRecordIds, notCleaned });
			}

			const force = req ? new URL(req.url).searchParams.get("force") === "true" : false;
			const { success, cleanedRecordIds, notCleaned } = await core.deleteTask(taskId, undefined, { force });
			if (!success) {
				return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			}
			broadcastDataUpdated();
			return Response.json({ success: true, cleanedRecordIds, notCleaned });
		} catch (error) {
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const deleteState = readMovedState(error, "deleteState");
			if (deleteState) {
				broadcastDataUpdated();
				const message = error instanceof Error ? error.message : "Failed to delete task";
				console.error("Error deleting task after it moved:", error);
				return Response.json({ error: message, deleteState }, { status: 500 });
			}
			if (
				isAmbiguousIdError(error) ||
				isAmbiguousTaskIdError(error) ||
				isCreateLockError(error) ||
				isTaskLockError(error)
			) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			const message = error instanceof Error ? error.message : "Failed to delete task";
			console.error("Error deleting task:", error);
			return Response.json({ error: message }, { status: 500 });
		}
	}

	async function handleDemoteTask(taskId: string): Promise<Response> {
		try {
			const demotion = await core.demoteTask(taskId);
			if (!demotion) {
				return Response.json({ error: taskNotFoundMessage(taskId) }, { status: 404 });
			}

			broadcastDataUpdated();
			const { task: _draft, ...report } = demotion;
			return Response.json({ success: true, ...report });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to demote task";
			const conflict = isAmbiguousTaskIdError(error) || isCreateLockError(error) || isTaskLockError(error);
			const knownDemotionState = readMovedState(error, "demotionState");
			const demotionFailureCause = readMutationDemotionCause(error);
			if (knownDemotionState) {
				broadcastDataUpdated();
			}
			if (!conflict) {
				console.error("Error demoting task:", error);
			}
			const status = knownDemotionState ? 500 : conflict ? 409 : 500;
			return Response.json(
				{
					error: message,
					...(knownDemotionState ? { demotionState: knownDemotionState } : {}),
					...(demotionFailureCause ? { demotionFailureCause } : {}),
				},
				{ status },
			);
		}
	}

	async function handlePromoteTaskAnswer(req: Request, taskId: string): Promise<Response> {
		try {
			const input = await req.json();
			if (!input || typeof input !== "object" || Array.isArray(input)) {
				return Response.json({ error: "Expected a question number and decision fields." }, { status: 400 });
			}
			const { index, ...edits } = input;
			const decision = await core.promoteTaskAnswer(taskId, index, edits);
			return Response.json(decision);
		} catch (error) {
			if (error instanceof SyntaxError)
				return Response.json({ error: "Invalid JSON decision promotion" }, { status: 400 });
			if (
				isAmbiguousIdError(error) ||
				isAmbiguousTaskIdError(error) ||
				isCreateLockError(error) ||
				isTaskLockError(error)
			) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			if (error instanceof ChangeNotCommittedError) return Response.json({ error: error.message }, { status: 500 });
			console.error("Error promoting task answer:", error);
			return Response.json({ error: "Failed to promote task answer" }, { status: 500 });
		}
	}

	async function handleToggleTaskCheckbox(req: Request, taskId: string): Promise<Response> {
		try {
			const payload = await req.json();
			const task = await core.toggleTaskMarkdownCheckbox(taskId, payload);
			broadcastDataUpdated();
			return Response.json(await taskDetail(task, isDraftId(taskId)));
		} catch (error) {
			if (error instanceof SyntaxError) return Response.json({ error: "Invalid request payload" }, { status: 400 });
			if (error instanceof RecordChangedError) return recordChangedResponse(error);
			if (isAmbiguousIdError(error) || isAmbiguousTaskIdError(error) || isTaskLockError(error)) {
				return Response.json({ error: error.message }, { status: 409 });
			}
			if (error instanceof RecordRefusedError) {
				return Response.json({ error: error.message }, { status: 400 });
			}
			const message = formatErrorForWeb(error instanceof Error ? error.message : "Failed to update checkbox");
			const status = /^(?:Task|Draft) not found:/i.test(message) ? 404 : 400;
			return Response.json({ error: message }, { status });
		}
	}

	async function handleReorderTask(req: Request): Promise<Response> {
		try {
			const body = await req.json();
			const taskId = typeof body.taskId === "string" ? body.taskId : "";
			const targetStatus = typeof body.targetStatus === "string" ? body.targetStatus : "";
			const orderedTaskIds = Array.isArray(body.orderedTaskIds) ? body.orderedTaskIds : [];
			const targetMilestone = readTargetMilestone(body.targetMilestone);

			if (!taskId || !targetStatus || orderedTaskIds.length === 0) {
				return Response.json(
					{ error: "Missing required fields: taskId, targetStatus, and orderedTaskIds" },
					{ status: 400 },
				);
			}

			const { updatedTask, changedTasks } = await core.reorderTask({
				taskId,
				targetStatus,
				force: body.force === true,
				orderedTaskIds,
				targetMilestone,
				commitMessage: `Reorder tasks in ${targetStatus}`,
			});

			return Response.json({ success: true, task: taskRow(updatedTask), changedTasks: changedTasks.map(taskRow) });
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			const message = error instanceof Error ? error.message : "Failed to reorder task";
			if (isAmbiguousTaskIdError(error)) {
				return Response.json({ error: message }, { status: 409 });
			}
			// Cross-branch and validation errors are client errors (400), not server errors (500)
			const isCrossBranchError = message.includes("exists in branch");
			const isValidationError = message.includes("not found") || message.includes("Missing required");
			const status = isCrossBranchError || isValidationError ? 400 : 500;
			if (status === 500) {
				console.error("Error reordering task:", error);
			}
			return Response.json({ error: message }, { status });
		}
	}

	async function handleMoveTasks(req: Request): Promise<Response> {
		try {
			const body = await req.json();
			const taskIds = Array.isArray(body.taskIds) ? body.taskIds.filter((id: unknown) => typeof id === "string") : [];
			const targetStatus = typeof body.targetStatus === "string" ? body.targetStatus : "";
			const targetMilestone = readTargetMilestone(body.targetMilestone);

			if (taskIds.length === 0 || !targetStatus) {
				return Response.json({ error: "Missing required fields: taskIds and targetStatus" }, { status: 400 });
			}

			const { movedTasks, changedTasks, failures } = await core.moveTasksToStatus({
				taskIds,
				targetStatus,
				force: body.force === true,
				targetMilestone,
				commitMessage: `Move ${taskIds.length} tasks to ${targetStatus}`,
			});

			return Response.json({
				success: failures.length === 0,
				tasks: movedTasks.map(taskRow),
				changedTasks: changedTasks.map(taskRow),
				failures,
			});
		} catch (error) {
			if (error instanceof TaskCompletionConflict) return completionConflict(error);
			if (error instanceof RecordRefusedError) return Response.json({ error: error.message }, { status: 400 });
			const message = error instanceof Error ? error.message : "Failed to move tasks";
			const isValidationError = message.includes("required");
			if (!isValidationError) {
				console.error("Error moving tasks:", error);
			}
			return Response.json({ error: message }, { status: isValidationError ? 400 : 500 });
		}
	}

	async function handleGetDuplicateTasks(): Promise<Response> {
		try {
			await ensureServicesReady();
			const plan = await core.previewProjectDuplicateIdRepair();
			return Response.json({ ...plan, groups: duplicateGroupRows(plan.groups) });
		} catch (error) {
			return Response.json({ error: String(error) }, { status: 500 });
		}
	}

	async function handleRepairDuplicateTasks(req: Request): Promise<Response> {
		try {
			const body = (await req.json()) as { fingerprint?: unknown };
			const fingerprint = typeof body.fingerprint === "string" ? body.fingerprint.trim() : "";
			if (!fingerprint) {
				return Response.json({ error: "A repair preview fingerprint is required." }, { status: 400 });
			}
			const result = await core.repairProjectDuplicateIds(fingerprint);
			if ((result.remainingContentGroups?.length ?? 0) === 0 && result.changes.some((change) => Boolean(change.kind))) {
				broadcastDataUpdated();
			}
			return Response.json({ ...result, remainingGroups: duplicateGroupRows(result.remainingGroups) });
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			const status = message.includes("changed after the preview") ? 409 : 400;
			return Response.json({ error: message }, { status });
		}
	}

	async function handleCleanupPreview(req: Request): Promise<Response> {
		try {
			const url = new URL(req.url);
			const ageParam = url.searchParams.get("age");

			if (!ageParam) {
				return Response.json({ error: "Missing age parameter" }, { status: 400 });
			}

			const age = Number.parseInt(ageParam, 10);
			if (Number.isNaN(age) || age < 0) {
				return Response.json({ error: "Invalid age parameter" }, { status: 400 });
			}

			const tasksToCleanup = await core.getTerminalStatusTasksByAge(age);

			// Return preview of tasks to be cleaned up
			const preview = tasksToCleanup.map((task) => ({
				id: task.id,
				title: task.title,
				updatedDate: task.updatedDate,
				createdDate: task.createdDate,
			}));

			return Response.json({
				count: preview.length,
				tasks: preview,
			});
		} catch (error) {
			console.error("Error getting cleanup preview:", error);
			return Response.json({ error: "Failed to get cleanup preview" }, { status: 500 });
		}
	}

	async function handleCleanupExecute(req: Request): Promise<Response> {
		try {
			// The browser posts the IDs its preview showed, as `devkit cleanup` passes the IDs it listed,
			// so a task that became eligible after the preview is not archived.
			const body = (await req.json().catch(() => null)) as { taskIds?: unknown } | null;
			const taskIds = body?.taskIds;
			if (
				!Array.isArray(taskIds) ||
				taskIds.length === 0 ||
				!taskIds.every((id): id is string => typeof id === "string" && id.trim() !== "")
			) {
				return Response.json({ error: "taskIds must be a non-empty list of task IDs" }, { status: 400 });
			}
			const totalCount = taskIds.length;

			const result = await core.archiveTerminalStatusTasks(taskIds);
			const lines = formatCleanupResult(result, totalCount);
			for (const line of lines.failed) console.error(line);

			// Notify listeners to refresh
			broadcastDataUpdated();

			return Response.json({
				success: true,
				movedCount: result.archivedTaskIds.length,
				totalCount,
				failedTasks: result.failures.length > 0 ? result.failures.map((failure) => failure.taskId) : undefined,
				message: [...lines.skipped, ...lines.failed, lines.summary].join("\n"),
			});
		} catch (error) {
			console.error("Error executing cleanup:", error);
			return Response.json({ error: "Failed to execute cleanup" }, { status: 500 });
		}
	}

	const restore = (req: Request & { params: { id: string } }) => handleArchiveChange(req.params.id, "restore");
	return {
		restore,
		deleteDraft: (id: string) => handleDeleteTask(id),
		routes: {
			"/api/tasks": {
				GET: handleListTasks,
				POST: handleCreateTask,
			},
			"/api/task/:id": {
				GET: async (req: Request & { params: { id: string } }) => await handleGetTask(req.params.id),
			},
			"/api/tasks/:id": {
				GET: async (req: Request & { params: { id: string } }) => await handleGetTask(req.params.id),
				PUT: async (req: Request & { params: { id: string } }) => await handleUpdateTask(req, req.params.id),
			},
			"/api/tasks/:id/toggle-checkbox": {
				POST: (req: Request & { params: { id: string } }) => handleToggleTaskCheckbox(req, req.params.id),
			},
			"/api/tasks/:id/promote-answer": {
				POST: (req: Request & { params: { id: string } }) => handlePromoteTaskAnswer(req, req.params.id),
			},
			"/api/tasks/:id/archive": {
				POST: async (req: Request & { params: { id: string } }) => await handleArchiveChange(req.params.id, "archive"),
			},
			"/api/tasks/:id/restore": {
				POST: restore,
			},
			"/api/tasks/:id/delete": {
				POST: async (req: Request & { params: { id: string } }) => await handleDeleteTask(req.params.id, req),
			},
			"/api/tasks/:id/demote": {
				POST: async (req: Request & { params: { id: string } }) => await handleDemoteTask(req.params.id),
			},
			"/api/tasks/reorder": {
				POST: handleReorderTask,
			},
			"/api/tasks/move": {
				POST: handleMoveTasks,
			},
			"/api/tasks/cleanup": {
				GET: handleCleanupPreview,
			},
			"/api/tasks/duplicates": {
				GET: handleGetDuplicateTasks,
				POST: handleRepairDuplicateTasks,
			},
			"/api/tasks/cleanup/execute": {
				POST: handleCleanupExecute,
			},
		},
	};
}
