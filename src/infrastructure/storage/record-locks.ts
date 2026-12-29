import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import lockfile from "proper-lockfile";
import { decisionIdKey } from "../../features/decisions/domain/decision-id.ts";
import { documentIdKey } from "../../features/documents/domain/document-id.ts";
import type { ContentRecordKind } from "../../features/records/types/records.ts";
import { canonicalTaskId } from "../../features/tasks/domain/task-id.ts";
import type { Task } from "../../features/tasks/types/tasks.ts";
import { type GitCheckout, MOVE_LOCK_STALE_MS, moveLockPath } from "./stable-read.ts";

interface CreateLockOptions {
	timeoutMs?: number;
	retryDelayMs?: number;
	staleMs?: number;
}

interface CreateLockTarget {
	locksDir: string;
	project: string;
}

interface LockAttemptSettings {
	staleMs: number;
	retries: number;
	retryDelayMs: number;
}

const DEFAULT_CREATE_LOCK_TIMEOUT_MS = 30_000;
const DEFAULT_CREATE_LOCK_RETRY_DELAY_MS = 100;
const DEFAULT_CREATE_LOCK_STALE_MS = 10_000;
export const CREATE_LOCK_ERROR_CODE = "ECREATELOCK";
export const CREATE_LOCK_ERROR_MESSAGE =
	"Another task create/promote/demote operation is already in progress. Please try again.";

const CREATE_LOCK_ERROR_NAME = "CreateLockError";
const TASK_LOCK_ERROR_NAME = "TaskLockError";
const TASK_LOCK_ERROR_CODE = "ETASKLOCK";

function lockError(name: string, code: string, message: string, cause?: unknown): Error {
	const error = new Error(message, cause === undefined ? undefined : { cause }) as Error & { code?: string };
	error.name = name;
	error.code = code;
	return error;
}

function isLockError(error: unknown, name: string, code: string): error is Error {
	return error instanceof Error && error.name === name && (error as Error & { code?: string }).code === code;
}

function createLockError(message: string, cause?: unknown): Error {
	return lockError(CREATE_LOCK_ERROR_NAME, CREATE_LOCK_ERROR_CODE, message, cause);
}

function taskLockError(message: string, cause?: unknown): Error {
	return lockError(TASK_LOCK_ERROR_NAME, TASK_LOCK_ERROR_CODE, message, cause);
}

export function isCreateLockError(error: unknown): error is Error {
	return isLockError(error, CREATE_LOCK_ERROR_NAME, CREATE_LOCK_ERROR_CODE);
}

export function isTaskLockError(error: unknown): error is Error {
	return isLockError(error, TASK_LOCK_ERROR_NAME, TASK_LOCK_ERROR_CODE);
}

/** Raises the shared fail-fast lock failure for contention detected outside an acquisition. */
export function newTaskLockError(taskId: string): Error {
	return taskLockError(taskLockErrorMessage(taskId));
}

export function taskLockErrorMessage(taskId: string): string {
	return `Edit failed: ${taskId} is being modified by another process; retry if appropriate.`;
}

/**
 * The only handle through which a draft may be read or mutated: the exact file plus the id
 * derived from that file's name. Nothing may re-resolve a draft id to a different path.
 */
export interface DraftFileReference {
	filePath: string;
	canonicalId: string;
}

/** Lock keys follow the current data directory and the shared repository of a worktree. */
export abstract class RecordLocks {
	abstract get devkitDir(): string;
	abstract get devkitDirName(): string;
	abstract getGitCheckout(): Promise<GitCheckout | null>;
	private toCreateLockError(error: unknown): Error {
		if (isCreateLockError(error)) {
			return error;
		}

		const code = (error as NodeJS.ErrnoException | undefined)?.code;
		if (code === "ELOCKED") {
			return createLockError(CREATE_LOCK_ERROR_MESSAGE, error);
		}
		if (code === "ECOMPROMISED") {
			return createLockError("Task creation lock was interrupted. Please try again.", error);
		}
		return error instanceof Error ? error : new Error(String(error));
	}

	private toTaskLockError(error: unknown, taskId: string): Error {
		if (isTaskLockError(error)) {
			return error;
		}

		const code = (error as NodeJS.ErrnoException | undefined)?.code;
		if (code === "ELOCKED") {
			return taskLockError(taskLockErrorMessage(taskId), error);
		}
		if (code === "ENOENT") {
			// The file was moved or removed between loading the snapshot and locking it.
			return taskLockError(`Edit failed: ${taskId} was moved or removed by another process.`, error);
		}
		if (code === "ECOMPROMISED") {
			return taskLockError(`Edit failed: the lock on ${taskId} was interrupted; retry if appropriate.`, error);
		}
		return error instanceof Error ? error : new Error(String(error));
	}

	private async getCreateLockTarget(devkitDir: string): Promise<CreateLockTarget> {
		const commonGitDir = await this.getGitCheckout();
		if (commonGitDir) {
			const project = `${commonGitDir.prefix}${this.devkitDirName}`;
			const key = createHash("sha256").update(project).digest("hex");
			return {
				project: join(commonGitDir.directory, key),
				locksDir: join(commonGitDir.directory, "devkit", "locks", key),
			};
		}

		return {
			project: devkitDir,
			locksDir: join(devkitDir, ".locks"),
		};
	}

	/** Coordinate the shared fields of one identity across linked checkouts. */
	async withSharedTaskLocks<T>(ids: string[], apply: (project: string) => Promise<T>): Promise<T> {
		const { locksDir, project } = await this.getCreateLockTarget(this.devkitDir);
		const keys = [...new Set(ids.map((id) => canonicalTaskId(id)))].sort();
		const acquire = async (index: number): Promise<T> => {
			const id = keys[index];
			if (!id) return apply(project);
			const key = createHash("sha256").update(id).digest("hex");
			return this.withLockTarget(
				undefined,
				join(locksDir, `fields-${key}`),
				{ staleMs: DEFAULT_CREATE_LOCK_STALE_MS, retries: 0, retryDelayMs: 0 },
				(error) => this.toTaskLockError(error, id),
				() => acquire(index + 1),
			);
		};
		return acquire(0);
	}

	// Uses a maintained lockfile with stale-lock recovery.
	async withCreateLock<T>(fn: () => Promise<T>, options: CreateLockOptions = {}): Promise<T> {
		const devkitDir = this.devkitDir;
		return this.lockAllocation(await this.getCreateLockTarget(devkitDir), fn, options);
	}

	/** Order both allocation locks by the actual shared targets. The two sides
	 * may be opened through different checkout paths in the other process. */
	async withProjectMoveLocks<T>(other: RecordLocks, fn: () => Promise<T>): Promise<T> {
		const [a, b] = await Promise.all([
			this.getCreateLockTarget(this.devkitDir),
			other.getCreateLockTarget(other.devkitDir),
		]);
		if (a.project === b.project) throw new Error("The source and destination point to the same DevKit project.");
		const [first, second] = a.project < b.project ? ([a, b] as const) : ([b, a] as const);
		return this.lockAllocation(first, () => this.lockAllocation(second, fn));
	}

	private async lockAllocation<T>(
		lockTarget: CreateLockTarget,
		fn: () => Promise<T>,
		options: CreateLockOptions = {},
	): Promise<T> {
		const timeoutMs = options.timeoutMs ?? DEFAULT_CREATE_LOCK_TIMEOUT_MS;
		const retryDelayMs = options.retryDelayMs ?? DEFAULT_CREATE_LOCK_RETRY_DELAY_MS;
		return await this.withLockTarget(
			undefined,
			join(lockTarget.locksDir, "create"),
			{
				staleMs: options.staleMs ?? DEFAULT_CREATE_LOCK_STALE_MS,
				retryDelayMs,
				retries: Math.max(Math.ceil(timeoutMs / retryDelayMs) - 1, 0),
			},
			(error) => this.toCreateLockError(error),
			fn,
		);
	}

	/**
	 * Per-task counterpart of the create lock, used to serialize a task's read-modify-write.
	 * It fails fast instead of waiting: on contention the caller (human or agent) decides
	 * whether to retry, and nothing is merged or overwritten behind their back.
	 *
	 * The lock target is the task file itself because proper-lockfile keys its in-process
	 * lock registry by target path: a shared target with per-task lockfile paths would
	 * clobber concurrent locks held by one process. Unlike the create lock, the lockfile
	 * lives under this project's devkit directory rather than the shared git common dir:
	 * an edit protects one file, so sibling worktrees editing their own copy of a task must
	 * not fail each other.
	 */
	async withTaskLock<T>(task: Pick<Task, "id" | "filePath">, fn: () => Promise<T>): Promise<T> {
		const filePath = task.filePath?.trim();
		if (!filePath) {
			throw new Error(`Cannot lock task ${task.id} for editing without its file path.`);
		}
		return await this.withEntityLock("task", canonicalTaskId(task.id), fn, filePath);
	}

	/**
	 * Draft counterpart of the per-task lock. The lock key is namespaced by store so a project
	 * whose task prefix is "draft" does not make an unrelated task contend with its draft twin,
	 * while two editors of the same draft file still fail fast against each other.
	 */
	async withDraftLock<T>(reference: DraftFileReference, fn: () => Promise<T>): Promise<T> {
		return await this.withEntityLock("draft", reference.canonicalId, fn, reference.filePath);
	}

	/** Lock the stable ID before looking up a filename that another edit can change. */
	async withContentRecordLock<T>(
		kind: ContentRecordKind,
		id: string,
		fn: () => Promise<T>,
		documentFilePath?: string,
	): Promise<T> {
		const key = documentFilePath
			? `file:${documentFilePath}`
			: kind === "document"
				? documentIdKey(id)
				: decisionIdKey(id);
		// An empty ID cannot match a record. Let the caller return its usual missing-record result.
		if (!key) return await fn();
		return await this.withEntityLock(kind, key, fn);
	}

	private async withEntityLock<T>(
		scope: "task" | "draft" | ContentRecordKind,
		entityId: string,
		fn: () => Promise<T>,
		filePath?: string,
	): Promise<T> {
		const lockKey = entityId
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9._-]+/g, "-")
			.replace(/^\.+/, "");
		let lockName = `${scope}-${lockKey || "unknown"}`;
		// Content IDs come from Markdown. Hash IDs that cannot keep their exact spelling in a portable lock filename.
		if (filePath === undefined && (lockKey !== entityId || lockName.length > 255 || lockName.endsWith("."))) {
			lockName = `${scope}-${createHash("sha256").update(entityId).digest("hex")}`;
		}
		return await this.withLockTarget(
			filePath,
			join(this.devkitDir, ".locks", lockName),
			{ staleMs: DEFAULT_CREATE_LOCK_STALE_MS, retries: 0, retryDelayMs: 0 },
			(error) => this.toTaskLockError(error, entityId),
			fn,
		);
	}

	/**
	 * Hold a stable set of task locks for one operation. The callback runs only after every
	 * lock is acquired, so a contended task cannot leave an earlier write from a bulk operation
	 * on disk. Sorting also keeps multi-task operations from acquiring the same locks in opposite
	 * orders and deadlocking each other.
	 */
	async withTaskLocks<T>(tasks: Array<Pick<Task, "id" | "filePath">>, fn: () => Promise<T>): Promise<T> {
		const uniqueTasks = this.orderedLockTargets(
			tasks,
			(task) => canonicalTaskId(task.id),
			(task) => task.id,
		);

		return this.withOrderedLocks(uniqueTasks, (task, next) => this.withTaskLock(task, next), fn);
	}

	/** Draft counterpart of {@link withTaskLocks}: every draft lock is held, in a stable order, before `fn` runs. */
	async withDraftLocks<T>(references: DraftFileReference[], fn: () => Promise<T>): Promise<T> {
		const ordered = this.orderedLockTargets(
			references,
			(ref) => ref.filePath,
			(ref) => ref.canonicalId,
		);

		return this.withOrderedLocks(ordered, (reference, next) => this.withDraftLock(reference, next), fn);
	}

	/** Decision counterpart of {@link withTaskLocks}: the lock of every decision ID is held, in a stable order, before `fn` runs. */
	async withDecisionLocks<T>(decisionIds: string[], fn: () => Promise<T>): Promise<T> {
		const ordered = Array.from(new Set(decisionIds.map((id) => decisionIdKey(id) ?? id))).sort();

		return this.withOrderedLocks(ordered, (id, next) => this.withContentRecordLock("decision", id, next), fn);
	}

	private orderedLockTargets<K>(targets: K[], key: (item: K) => string, order: (item: K) => string) {
		const unique = new Map(targets.map((target) => [key(target), target]));
		return Array.from(unique.values()).sort((a, b) => order(a).localeCompare(order(b)));
	}

	private async withOrderedLocks<K, T>(
		ordered: readonly K[],
		lock: (key: K, next: () => Promise<T>) => Promise<T>,
		fn: () => Promise<T>,
	): Promise<T> {
		const acquire = async (index: number): Promise<T> => {
			const key = ordered[index];
			if (!key) return await fn();
			return await lock(key, async () => await acquire(index + 1));
		};
		return await acquire(0);
	}

	private async withLockTarget<T>(
		existingTarget: string | undefined,
		lockDir: string,
		settings: LockAttemptSettings,
		toError: (error: unknown) => Error,
		fn: () => Promise<T>,
	): Promise<T> {
		await mkdir(dirname(lockDir), { recursive: true });

		let release: (() => Promise<void>) | undefined;
		try {
			// Without an existing target, proper-lockfile can use the per-ID lock directory itself as its registry key.
			release = await lockfile.lock(existingTarget ?? lockDir, {
				lockfilePath: lockDir,
				realpath: existingTarget !== undefined,
				stale: Math.max(settings.staleMs, 2_000),
				retries: {
					retries: settings.retries,
					factor: 1,
					minTimeout: settings.retryDelayMs,
					maxTimeout: settings.retryDelayMs,
					randomize: false,
				},
			});
		} catch (error) {
			throw toError(error);
		}

		try {
			const result = await fn();
			try {
				await release?.();
			} catch (error) {
				throw toError(error);
			}
			return result;
		} catch (error) {
			if (release) {
				try {
					await release();
				} catch {
					// Preserve the original operation error if lock cleanup also fails.
				}
			}
			throw error;
		}
	}

	// Directory moves are short. Only movers wait for each other. Ordinary edits on
	// independent files and all stable reads can proceed in parallel.
	async withRecordMove<T>(move: () => Promise<T>): Promise<T> {
		return this.withLockTarget(
			undefined,
			moveLockPath(this.devkitDir),
			{ staleMs: MOVE_LOCK_STALE_MS, retries: 200, retryDelayMs: 10 },
			(error) => this.toTaskLockError(error, "record move"),
			move,
		);
	}

	async withDependencyLock<T>(apply: () => Promise<T>): Promise<T> {
		// Creates, promotions and deletion cleanup also validate the dependency graph.
		const { locksDir } = await this.getCreateLockTarget(this.devkitDir);
		return this.withLockTarget(
			undefined,
			join(locksDir, "create"),
			{ staleMs: DEFAULT_CREATE_LOCK_STALE_MS, retries: 0, retryDelayMs: 0 },
			(error) => this.toTaskLockError(error, "task dependencies"),
			apply,
		);
	}
}
