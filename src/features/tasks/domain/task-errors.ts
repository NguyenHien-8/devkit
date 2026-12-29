import { RecordRefusedError } from "../../../shared/entity-id.ts";

/**
 * A change targeted a task that exists only in the archive, where tasks are read-only. Restoring
 * the task is the way to change it, so the message names the command.
 */
export class TaskArchivedError extends RecordRefusedError {
	constructor(taskId: string) {
		super(
			`Task ${taskId} is archived. Archived tasks are read-only. Restore it to the board first: devkit task restore ${taskId}`,
		);
		this.name = "TaskArchivedError";
	}
}

/** A lifecycle operation targeted a task that exists only on another branch; it is read-only here. */
export class TaskOnOtherBranchError extends RecordRefusedError {
	constructor(taskId: string, branch: string | undefined) {
		const where = branch ? `on branch "${branch}"` : "on another branch";
		super(`Task ${taskId} exists only ${where} and is read-only here. Switch to that branch to change it.`);
		this.name = "TaskOnOtherBranchError";
	}
}

/** Archive or restore found a file with the task file's name already in the destination. Nothing was changed. */
export class TaskFileExistsError extends RecordRefusedError {
	constructor(taskId: string, operation: "archive" | "completed" | "restore", fileName: string) {
		super(
			operation === "archive"
				? `Task ${taskId} cannot be archived: the archive already has a file named ${fileName}.`
				: operation === "completed"
					? `Task ${taskId} cannot be archived: devkit/completed already has a file named ${fileName}.`
					: `Task ${taskId} cannot be restored: the board already has a file named ${fileName}.`,
		);
		this.name = "TaskFileExistsError";
	}
}

/** Deleting finished project history requires an explicit --force, including during an upgrade. */
export class CompletedTaskDeleteProtectedError extends RecordRefusedError {
	constructor(taskId: string, location = "devkit/completed/") {
		super(
			`Task ${taskId} is a completed record in ${location}. Pass --force to permanently delete completed project history.`,
		);
		this.name = "CompletedTaskDeleteProtectedError";
	}
}

/** Delete or restore targeted a task that is on the board; both act on archived tasks only. */
export class TaskNotArchivedError extends RecordRefusedError {
	constructor(taskId: string, operation: "delete" | "restore") {
		super(
			operation === "delete"
				? `Task ${taskId} is not archived. A task must be archived before it can be deleted.`
				: `Task ${taskId} is not archived. It is already on the board.`,
		);
		this.name = "TaskNotArchivedError";
	}
}

/**
 * Delete targeted a task that tasks or drafts still name as their parent. A subtask's ID is built
 * on the ID the delete would release, and promoting such a draft gives it an ID built on it too.
 */
export class TaskHasSubtasksError extends RecordRefusedError {
	constructor(taskId: string, subtaskIds: string[]) {
		super(`Task ${taskId} cannot be deleted while its subtasks exist: ${subtaskIds.join(", ")}.`);
		this.name = "TaskHasSubtasksError";
	}
}
