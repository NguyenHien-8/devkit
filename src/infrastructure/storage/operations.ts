import { createHash, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import { lstat, mkdir, readdir, readFile, realpath, rename, stat, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
	directory,
	externalWorkspace,
	inside,
	ownerRelative,
	registry,
	repositoryIds,
	scanSource,
	scopeWorkspace,
	sourceBinding,
} from "../../../shared/external-storage.ts";
import { trimmedValues } from "../../../shared/text.ts";
import { decisionIdKey, decisionIdsEqual, findDecisionById } from "../../features/decisions/domain/decision-id.ts";
import type { Decision } from "../../features/decisions/types/decisions.ts";
import {
	documentIdsEqual,
	documentNotFoundMessage,
	findDocumentBySelector,
	isDocumentFileSelector,
	isHiddenName,
	normalizeDocumentId,
} from "../../features/documents/domain/document-id.ts";
import {
	getDocumentSubPathFromRelativePath,
	normalizeDocumentRelativePath,
	normalizeDocumentSubPath,
} from "../../features/documents/domain/document-path.ts";
import type { Document, ManagedDocument, MarkdownDocumentFile } from "../../features/documents/types/documents.ts";
import { findMilestoneRestoreConflict } from "../../features/milestones/domain/milestone-lifecycle.ts";
import type { Milestone } from "../../features/milestones/types/milestones.ts";
import { planMetadata } from "../../features/planning/domain/records.ts";
import type { DraftIdentityFindings } from "../../features/records/domain/duplicate-detection.ts";
import { attachMutationState } from "../../features/records/domain/mutation-state.ts";
import type { ContentRecord, ContentRecordKind } from "../../features/records/types/records.ts";
import {
	buildGlobPattern,
	extractAnyPrefix,
	filenameMatchesId,
	idForFilename,
	normalizeId,
} from "../../features/settings/domain/prefix-config.ts";
import type { DevKitConfig, DevKitConfigInput } from "../../features/settings/types/settings.ts";
import { normalizeDueDate } from "../../features/tasks/domain/due-date.ts";
import {
	AmbiguousTaskIdError,
	draftIdsMatchLoosely,
	extractDraftIdFromFilename,
	extractTaskIdFromFilename,
	findDuplicateDraftFilenameGroups,
	findTaskFile,
	isAmbiguousTaskIdError,
	normalizeTaskIdentity,
	taskIdsEqual,
	type UnreadableTaskFile,
	UnreadableTaskFileError,
} from "../../features/tasks/domain/task-path.ts";
import { sortByTaskId } from "../../features/tasks/domain/task-sorting.ts";
import type { Task } from "../../features/tasks/types/tasks.ts";
import { normalizeBrowserHostname } from "../../shared/browser-host.ts";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES, DEVKIT_DATA_VERSION } from "../../shared/constants/index.ts";
import { AmbiguousIdError, isAmbiguousIdError, RecordRefusedError } from "../../shared/entity-id.ts";
import { isWithin } from "../../shared/path-within.ts";
import { assertRevision, getRevision, RecordChangedError } from "../../shared/revision.ts";
import { requireStoredDate } from "../../shared/utc-timestamp.ts";
import {
	addDocumentIdentity,
	markdownHeader,
	setDocumentExclusion,
	updateMarkdownFile,
} from "../markdown/document-file.ts";
import { patchFrontmatter } from "../markdown/frontmatter.ts";
import {
	parseDecision,
	parseDocument,
	parseMilestone,
	parseTask,
	parseTaskSummary,
	TaskDependenciesParseError,
	TaskHistoryParseError,
} from "../markdown/parser.ts";
import { serializeDecision, serializeDocument, serializeTask } from "../markdown/serializer.ts";
import { taskWithDetails } from "../markdown/task-body.ts";
import { serializeConfig } from "./config-serialization.ts";
import type { DevKitConfigSource } from "./devkit-directory.ts";
import {
	type DevKitDirectoryResolution,
	type LocalDataLocation,
	localDataLocation,
	normalizeProjectDevKitDirectory,
	resolveDevKitDirectory,
	resolveDevKitDirectoryFromRootConfig,
} from "./devkit-directory.ts";
import { parseConfig } from "./parse-config.ts";
import { physicalEntries, requirePhysicalFile } from "./physical-records.ts";
import { type DraftFileReference, RecordLocks } from "./record-locks.ts";
import { RepositoryRoots } from "./repository-roots.ts";
import { pinOwner } from "./scope-registry.ts";
import { listCompletely, listMatchingFiles, readStableDirectories, stableCheckoutVersion } from "./stable-read.ts";
import { assertIsolatedTree, atomicFile, exists } from "./storage-transfer.ts";
import { decodeUtf8 } from "./utf8.ts";
import { ensureDirectoryExists, recordSource, writeRecordFile } from "./write-record.ts";
export interface WorkingCopyTaskLists {
	activeTasks: Task[];
	archivedTasks: Task[];
}

type TaskChangeTimes = Map<string, number | null>;

export interface WorkingCopyTaskScan extends WorkingCopyTaskLists {
	directoriesUnchanged(): Promise<boolean>;
	changeTimes?: TaskChangeTimes;
}

const TASK_FILE_READ_CONCURRENCY = 32;

interface ParsedTaskFile {
	content: string;
	task: Task;
}

/**
 * Records a directory-level listing failure so callers can report it instead of treating an
 * unreadable directory as an empty one. A directory that does not exist yet is normal and is
 * reported as empty; anything else means the contents could not be inspected. The empty string
 * denotes the content directory itself.
 */
function recordUnreadableDirectory(error: unknown, unreadable?: string[]): void {
	if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return;
	unreadable?.push("");
}

function requireRecordFilename(name: string, recordKind: string): string {
	if (name === "" || name === "." || name === ".." || /[\\/]/.test(name)) {
		throw new Error(`${recordKind} path must be one file name in its folder: ${name}`);
	}
	return name;
}

/** Whether `path` is `directory` itself or lies inside it. Both are real paths, with links resolved. */
function isWithinDirectory(directory: string, path: string): boolean {
	return path === directory || path.startsWith(`${directory}${sep}`);
}

function normalizeRecordTimestamps(record: Task | Document): void {
	record.createdDate = requireStoredDate(record.createdDate);
	if (record.updatedDate) record.updatedDate = requireStoredDate(record.updatedDate);
}

/** Recovery needs both copies if an outside edit prevented a link from being restored. */
export class IncompleteMoveError extends RecordRefusedError {}

/** A workspace move publishes the new file before changing links, then removes the original last. */
export interface RecordMoveLinks {
	linkHashes?: Record<string, string>;
	rewriteBody(body: string): string;
	sourceQuestion?: string;
	updateLinks(removeSource: () => Promise<void>): Promise<void>;
}

export class DraftParseError extends Error {
	constructor(filename: string) {
		super(`Draft file ${filename} could not be parsed. Repair or remove the file, then rerun the edit.`);
		this.name = "DraftParseError";
	}
}

export class DraftIdentityError extends Error {
	constructor(filename: string, frontmatterId: string, filenameId: string | null) {
		super(
			`Draft file ${filename} declares frontmatter id ${frontmatterId}, which does not match its filename id ${filenameId ?? "(unreadable)"}. Fix the frontmatter id or rename the file so they agree, then rerun the edit.`,
		);
		this.name = "DraftIdentityError";
	}
}

/** The YAML parser describes a fault in its first line, which ends with the line and column in the file, as "(3:14)". */
function readFaultReason(error: unknown): string {
	const [firstLine = ""] = (error instanceof Error ? error.message : String(error)).split("\n");
	return firstLine.replace(/ \((\d+):\d+\)$/, " (line $1)").replace(/\.$/, "");
}

const PROJECT_FILE_TEXT_LIMIT = 1024 * 1024;

export class ProjectFileError extends Error {
	constructor(
		readonly reason: "invalid" | "outside" | "missing" | "unsupported",
		message: string,
		readonly path?: string,
	) {
		super(message);
	}
}

function formatMegabytes(bytes: number): string {
	return `${Math.ceil((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

export class DevKitDirectoryChangedError extends Error {
	constructor() {
		super(
			"The configured DevKit directory changed. Restore its original value or restart the workspace browser to use the new directory.",
		);
	}
}

/** Git switched the branch during an edit. A new edit must start from the records of the new branch. */
export class CheckoutChangedError extends Error {
	constructor() {
		super("The checkout changed during this edit. Open the task again.");
	}
}
export type RecordWrite = { root: string; id: string } & (
	| { kind: "task"; path: string; previousPath?: string }
	| { kind: "document" | "decision" }
);
type WriteListener = (change: RecordWrite) => Promise<void>;

export class FileSystem extends RecordLocks {
	private readonly repositories: RepositoryRoots;
	private readonly listeners = new Set<WriteListener>();

	onRecordWrite(listener: WriteListener): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private async publishWrite(change: RecordWrite): Promise<void> {
		for (const listener of this.listeners) await listener(change);
	}

	private pinnedDevKitDirectory?: string;
	private readonly external: boolean;
	private location: LocalDataLocation;
	private readonly projectRoot: string;
	private cachedConfig: DevKitConfig | null = null;
	private cachedConfigSnapshot: { path: string; content: string } | null = null;
	private readonly parsedTaskFiles = new Map<string, ParsedTaskFile>();
	private taskParseCacheEpoch = 0;
	private taskFileReadGeneration = 0;
	private readonly taskFileReadGenerations = new Map<string, number>();
	private activeTaskFileReads = 0;
	private readonly pendingTaskFileReads: Array<() => void> = [];

	constructor(
		projectRoot: string,
		private readonly workspaceRecords?: { directory: string; config: DevKitConfig },
	) {
		super();
		this.projectRoot = projectRoot;
		this.repositories = new RepositoryRoots(projectRoot, () => this.loadConfig());
		const resolution = workspaceRecords
			? resolveDevKitDirectoryFromRootConfig(projectRoot, workspaceRecords.directory)
			: resolveDevKitDirectory(projectRoot);
		this.location = localDataLocation(resolution);
		const central = externalWorkspace(projectRoot);
		const aggregate = central || Boolean(scopeWorkspace(projectRoot));
		this.external = aggregate || Boolean(sourceBinding(projectRoot));
		if (this.external) this.owner = pinOwner(projectRoot, central);
		if (this.external && inside(join(projectRoot, "continuity"), this.location.dataRoot))
			throw new Error("Keep continuity separate from records.");
		if (aggregate && this.location.directory !== "devkit")
			throw new Error("Workspace records must stay in the shared devkit folder.");
		if (this.external) {
			assertIsolatedTree(projectRoot, this.location.dataRoot);
			this.pinDevKitDirectory();
		}
	}

	/** A workspace project key owns one data directory for the lifetime of its Core. */
	pinDevKitDirectory(): void {
		this.pinnedDevKitDirectory = this.location.dataRoot;
	}

	assertDevKitDirectoryBinding(candidate?: string): void {
		if (this.pinnedDevKitDirectory === undefined) return;
		if (this.external) assertIsolatedTree(this.projectRoot, this.location.dataRoot);
		const current =
			candidate ??
			resolveDevKitDirectory(this.projectRoot).devkitPath ??
			join(this.projectRoot, DEFAULT_DIRECTORIES.DEVKIT);
		if (resolve(current) !== resolve(this.pinnedDevKitDirectory)) throw new DevKitDirectoryChangedError();
	}

	private recordDirectory(subpath: string) {
		const folder = join(this.location.dataRoot, subpath);
		if (this.external) {
			let current = folder;
			while (!exists(current) && current !== this.projectRoot) {
				const parent = dirname(current);
				if (parent === current) throw new Error("Missing workspace data directory.");
				current = parent;
			}
			directory(current);
		}
		return folder;
	}

	// Public accessors for directory paths
	get devkitDir(): string {
		return this.recordDirectory("");
	}
	get devkitDirName(): string {
		return this.location.directory;
	}
	get draftsDir() {
		return this.recordDirectory(DEFAULT_DIRECTORIES.DRAFTS);
	}
	private get archiveDraftsDir() {
		return this.recordDirectory(DEFAULT_DIRECTORIES.ARCHIVE_DRAFTS);
	}
	get tasksDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.TASKS);
	}
	get completedTasksDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.COMPLETED);
	}
	get archiveTasksDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.ARCHIVE_TASKS);
	}
	isTaskInCompletedDir(task: Pick<Task, "filePath">): boolean {
		if (!task.filePath) return false;
		return isWithin(resolve(this.completedTasksDir), resolve(task.filePath));
	}
	get archiveMilestonesDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.ARCHIVE_MILESTONES);
	}
	get decisionsDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.DECISIONS);
	}

	get docsDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.DOCS);
	}

	get archiveDocsDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.ARCHIVE_DOCS);
	}

	get archiveDecisionsDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.ARCHIVE_DECISIONS);
	}

	get milestonesDir(): string {
		return this.recordDirectory(DEFAULT_DIRECTORIES.MILESTONES);
	}

	get configFilePath(): string {
		return this.location.configPath;
	}

	/** Get the project root directory */
	get rootDir(): string {
		return this.projectRoot;
	}

	/** Resolves a local or absolute path to a regular file in this project's checkout. */
	async resolveProjectFile(path: string): Promise<{ filePath: string; size: number }> {
		if (!path || path.includes("\0")) throw new ProjectFileError("invalid", "The file path is empty or not valid.");
		try {
			this.owner?.check();
			// realpath must follow a directory link before applying a subsequent "..".
			const source = scanSource(this.projectRoot);
			const candidate = isAbsolute(path) ? path : `${source}${sep}${path}`;
			const filePath = await realpath(candidate);
			const crossesProject =
				this.external && source === this.projectRoot && !isWithin(this.location.dataRoot, filePath);
			if (crossesProject || !isWithin(await realpath(source), filePath)) {
				throw new ProjectFileError("outside", `${path} is outside the project folder.`);
			}
			const stats = await stat(filePath);
			if (stats.isDirectory()) throw new ProjectFileError("unsupported", `${path} is a folder, not a file.`);
			if (!stats.isFile()) throw new ProjectFileError("unsupported", `${path} is not a regular file.`);
			this.owner?.check();
			return { filePath, size: stats.size };
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (code === "ENOENT" || code === "ENOTDIR")
				throw new ProjectFileError("missing", `${path} is not in this checkout.`);
			if (code === "ELOOP")
				throw new ProjectFileError("unsupported", `${path} cannot be opened: its symbolic links form a loop.`);
			throw error;
		}
	}

	/** Reads small UTF-8 files. As in Git, a NUL in the first 8,000 bytes marks a binary file. */
	async readProjectFileText(path: string): Promise<string> {
		const { filePath, size } = await this.resolveProjectFile(path);
		if (size > PROJECT_FILE_TEXT_LIMIT)
			throw new ProjectFileError(
				"unsupported",
				`${path} is ${formatMegabytes(size)}. The viewer shows files up to ${formatMegabytes(PROJECT_FILE_TEXT_LIMIT)}.`,
			);
		const bytes = await readFile(filePath);
		this.owner?.check();
		if (bytes.subarray(0, 8000).includes(0))
			throw new ProjectFileError("unsupported", `${path} is a binary file, so the viewer does not show it.`);
		return new TextDecoder().decode(bytes);
	}

	invalidateConfigCache(): void {
		this.refreshConfigResolution();
		this.cachedConfig = null;
		this.cachedConfigSnapshot = null;
	}

	getCachedConfigContent(sourceConfigPath: string): string | null {
		return this.cachedConfigSnapshot && resolve(this.cachedConfigSnapshot.path) === resolve(sourceConfigPath)
			? this.cachedConfigSnapshot.content
			: null;
	}

	publishConfig(config: DevKitConfig, sourceConfigPath: string, content: string): boolean {
		this.enforceStorageMode(config);
		const rootConfigPath = join(this.projectRoot, DEFAULT_FILES.ROOT_CONFIG);
		if (resolve(sourceConfigPath) === resolve(rootConfigPath)) {
			if (config.devkitDirectory !== undefined && normalizeProjectDevKitDirectory(config.devkitDirectory) === null) {
				return false;
			}
			const resolution = resolveDevKitDirectoryFromRootConfig(this.projectRoot, config.devkitDirectory);
			if (!resolution.devkitDir || !resolution.devkitPath || resolution.configSource !== "root") {
				return false;
			}
			this.applyConfigResolution(resolution);
		}
		this.cachedConfig = config;
		this.cachedConfigSnapshot = { path: sourceConfigPath, content };
		return true;
	}

	private refreshConfigResolution(): void {
		this.applyConfigResolution(resolveDevKitDirectory(this.projectRoot));
	}

	private applyConfigResolution(resolution: DevKitDirectoryResolution): void {
		this.bindLocation(localDataLocation(resolution));
	}

	private bindLocation(next: LocalDataLocation) {
		this.assertDevKitDirectoryBinding(next.dataRoot);
		if (resolve(next.dataRoot) !== resolve(this.location.dataRoot)) this.invalidateTaskParseCache();
		this.location = next;
	}

	setDevKitDirectory(devkitDir: string): void {
		const directory = normalizeProjectDevKitDirectory(devkitDir);
		if (!directory) throw new Error("DevKit directory must be a project-relative path.");
		const dataRoot = join(this.projectRoot, directory);
		this.bindLocation({
			...this.location,
			directory,
			dataRoot,
			configPath:
				this.location.configSource === "folder" ? join(dataRoot, DEFAULT_FILES.CONFIG) : this.location.configPath,
		});
	}

	private invalidateTaskParseCache(): void {
		this.taskParseCacheEpoch++;
		this.parsedTaskFiles.clear();
		this.taskFileReadGenerations.clear();
	}

	setConfigLocation(configSource: DevKitConfigSource): void {
		this.location.configSource = configSource;
		this.location.configPath =
			configSource === "root"
				? join(this.projectRoot, DEFAULT_FILES.ROOT_CONFIG)
				: join(this.location.dataRoot, DEFAULT_FILES.CONFIG);
	}

	resolveDevKitDirectoryInfo() {
		return resolveDevKitDirectory(this.projectRoot);
	}

	/** Returns the project's existing off-board task directories (`completed` and `archive/tasks`). */
	async getArchivedTaskDirs(scope: "all" | "completed" | "archived" = "all"): Promise<string[]> {
		const candidates =
			scope === "completed"
				? [this.completedTasksDir]
				: scope === "archived"
					? [this.archiveTasksDir]
					: [this.completedTasksDir, this.archiveTasksDir];
		const existing: string[] = [];
		for (const directory of candidates) {
			const realDirectory = await realpath(directory).catch(() => null);
			if (realDirectory !== null) existing.push(directory);
		}
		return existing;
	}

	async ensureDevKitStructure(): Promise<void> {
		const directories = [
			this.location.dataRoot,
			this.tasksDir,
			this.draftsDir,
			this.archiveTasksDir,
			this.archiveDraftsDir,
			this.milestonesDir,
			this.archiveMilestonesDir,
			this.docsDir,
			this.decisionsDir,
		];

		for (const dir of directories) {
			try {
				await mkdir(dir, { recursive: true });
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
				if (!(await stat(dir)).isDirectory()) throw error;
			}
		}
	}

	projectCheckoutRoot() {
		return this.repositories.projectCheckoutRoot();
	}
	getGitCheckout(projectRoot = this.projectRoot) {
		return this.repositories.getGitCheckout(projectRoot);
	}
	getRecordCheckouts(folders: string[]) {
		return this.repositories.getRecordCheckouts(folders);
	}

	/** Bind an edit to the checkout that supplied its input, even if a different
	 * branch has a task with the same ID and identical file bytes. */
	async checkoutGuard(): Promise<() => Promise<void>> {
		const checkout = await this.getGitCheckout();
		const expected = await stableCheckoutVersion(checkout);
		const directory = this.devkitDir;
		return async () => {
			if (directory !== this.devkitDir || expected !== (await stableCheckoutVersion(checkout)))
				throw new CheckoutChangedError();
		};
	}

	// Task operations
	/**
	 * The filename for the record's current title and the source file, if any. A task edit
	 * compares the stored title before moving a file, so other edits preserve legacy paths.
	 * A record that was read stays in its folder: a completed or archived task, or an archived
	 * draft, is written back where it is. A new record goes to the tasks or drafts folder.
	 */
	private async resolveTaskWriteTarget(
		task: Task,
		isDraft = false,
	): Promise<{ id: string; filePath: string; loadedFromPath: string | undefined }> {
		let prefix = isDraft ? "draft" : extractAnyPrefix(task.id);
		if (!prefix) prefix = (await this.loadConfig())?.prefixes?.task ?? "task";
		const id = normalizeId(task.id, prefix);
		const loadedFromPath = task.filePath?.trim() ? task.filePath : undefined;
		let directory = isDraft ? this.draftsDir : this.tasksDir;
		if (loadedFromPath) directory = dirname(loadedFromPath);
		let nameId = id;
		if (!isDraft && loadedFromPath) {
			const filenameId = extractTaskIdFromFilename(basename(loadedFromPath));
			// A title edit can replace the title portion but cannot repair a mismatched file ID.
			if (!filenameId || !taskIdsEqual(filenameId, id)) return { id, filePath: loadedFromPath, loadedFromPath };
			nameId = filenameId;
		}
		const filename = `${idForFilename(nameId)} - ${this.sanitizeFilename(task.title)}.md`;
		return { id, filePath: join(directory, filename), loadedFromPath };
	}

	async getTaskWritePath(task: Task, isDraft = false): Promise<string> {
		return (await this.resolveTaskWriteTarget(task, isDraft)).filePath;
	}

	// Transitions supply source content separately because their destination must be created as new.
	async saveTask(task: Task, sourceContent?: string): Promise<string> {
		const root = resolve(this.devkitDir);
		const previousPath = task.filePath;
		const { id: taskId, filePath: namedPath, loadedFromPath } = await this.resolveTaskWriteTarget(task);
		const prefix = extractAnyPrefix(taskId) ?? "task";
		let existingTask: Task | null = null;
		let originalContent = sourceContent;

		if (loadedFromPath) {
			try {
				originalContent ??= await Bun.file(loadedFromPath).text();
				existingTask = parseTask(originalContent);
			} catch (error) {
				if (error instanceof TaskDependenciesParseError || error instanceof TaskHistoryParseError) throw error;
				existingTask = null;
			}
		}

		if (loadedFromPath) assertRevision(`Task ${task.id}`, existingTask?.fileRevision, task.fileRevision);
		const persistedTaskId = existingTask?.id && taskIdsEqual(existingTask.id, task.id) ? existingTask.id : taskId;
		const normalizedParentTaskId = task.parentTaskId
			? normalizeId(task.parentTaskId, extractAnyPrefix(task.parentTaskId) ?? prefix)
			: undefined;
		const persistedParentTaskId =
			existingTask?.parentTaskId && task.parentTaskId && taskIdsEqual(existingTask.parentTaskId, task.parentTaskId)
				? existingTask.parentTaskId
				: normalizedParentTaskId;

		normalizeRecordTimestamps(task);
		// Normalize new task IDs before serialization, but preserve existing file identity on updates.
		const normalizedTask = {
			...task,
			id: persistedTaskId,
			parentTaskId: persistedParentTaskId,
		};
		const content = serializeTask(normalizedTask, originalContent);
		const titleChanged = existingTask && existingTask.title !== task.title;
		const filepath = loadedFromPath && !titleChanged ? loadedFromPath : namedPath;
		// An explicit path on a new task still needs an exclusive create.
		await writeRecordFile(
			this,
			filepath,
			content,
			recordSource(loadedFromPath, originalContent, "Task", task.id, task.fileRevision),
		);
		if (loadedFromPath) task.filePath = filepath;
		task.fileRevision = getRevision(content);
		await this.publishWrite({ kind: "task", root, id: task.id, path: filepath, previousPath });
		return filepath;
	}

	/** Replace only the version that was read. The caller holds its lock. `record` names it in the refusal. */
	async writeRecordIfUnchanged(path: string, before: string, after: string, record: string): Promise<void> {
		await writeRecordFile(this, path, after, { path, record, bytes: Buffer.from(before) });
	}

	async readWorkingCopyTaskLists(
		options: { readActive?: () => Promise<Task[]>; trackChanges?: boolean } = {},
	): Promise<WorkingCopyTaskScan> {
		const folders = [this.tasksDir, this.completedTasksDir, this.archiveTasksDir];
		return readStableDirectories(
			this.devkitDir,
			folders,
			async (directoriesUnchanged) => {
				const changeTimes = options.trackChanges ? new Map<string, number | null>() : undefined;
				const [activeTasks, archivedTasks] = await Promise.all([
					options.readActive ? options.readActive() : this.listTasks(changeTimes),
					this.listArchivedTasks("all", changeTimes),
				]);
				return { activeTasks, archivedTasks, directoriesUnchanged, changeTimes };
			},
			await this.getRecordCheckouts(folders),
		);
	}

	async loadTask(taskId: string): Promise<Task | null> {
		try {
			const { activeTasks, archivedTasks } = await this.readWorkingCopyTaskLists();
			const identityMatches = [...activeTasks, ...archivedTasks].filter((task) => taskIdsEqual(taskId, task.id));
			if (identityMatches.length > 1) {
				throw new AmbiguousTaskIdError(
					taskId,
					identityMatches.map((task) => task.filePath ?? task.id),
				);
			}
			const activeMatch = activeTasks.find((task) => taskIdsEqual(taskId, task.id));
			if (activeMatch?.filePath) return taskWithDetails(activeMatch);
			if (identityMatches.length === 1) return null;
			const match = await this.readNamedTask(taskId);
			return match && taskWithDetails(match);
		} catch (error) {
			if (isAmbiguousTaskIdError(error) || error instanceof UnreadableTaskFileError) throw error;
			return null;
		}
	}

	/**
	 * Lists skip unreadable files. An explicit lookup explains why the file with this ID in its name was skipped, also
	 * for a completed or archived task. It returns active tasks only.
	 */
	async readNamedTask(taskId: string): Promise<Task | null> {
		const file = await findTaskFile(taskId, this);
		if (!file) return null;
		const task = await this.readSkippedTaskFile(file.path);
		return file.isActive ? task : null;
	}

	/** The files that `listTasks` and `listArchivedTasks` left out of the given lists. Reads no other task file. */
	async findUnreadableTaskFiles({ activeTasks, archivedTasks }: WorkingCopyTaskLists): Promise<UnreadableTaskFile[]> {
		const listedPaths = new Set([...activeTasks, ...archivedTasks].map((task) => task.filePath));
		const skippedPaths: string[] = [];
		for (const directory of [this.tasksDir, ...(await this.getArchivedTaskDirs())]) {
			const paths = (await this.listTaskFileNames(directory)).map((name) => join(directory, name));
			skippedPaths.push(...paths.filter((path) => !listedPaths.has(path)));
		}
		const unreadable: UnreadableTaskFile[] = [];
		for (const path of skippedPaths.sort((left, right) => left.localeCompare(right))) {
			try {
				await this.readSkippedTaskFile(path);
			} catch (error) {
				if (!(error instanceof UnreadableTaskFileError)) throw error;
				unreadable.push(error.file);
			}
		}
		return unreadable;
	}

	/** Null when another program has removed the file since it was listed. */
	private async readSkippedTaskFile(filePath: string): Promise<Task | null> {
		try {
			return await this.readActiveTaskFile(filePath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return null;
			throw new UnreadableTaskFileError({
				path: relative(this.projectRoot, filePath).split(sep).join("/"),
				reason: readFaultReason(error),
			});
		}
	}

	/** A same-size edit can restore the modification time without changing the directory.
	 * Check file change times for new links and ID claims, and the exact text of every write target. */
	async recheckLockedTasks(scan: WorkingCopyTaskScan, locked: Task[]): Promise<WorkingCopyTaskLists> {
		if (!scan.changeTimes || !(await scan.directoriesUnchanged())) return this.readWorkingCopyTaskLists();
		const files = [...scan.changeTimes];
		for (let i = 0; i < files.length; i += TASK_FILE_READ_CONCURRENCY) {
			const batch = files.slice(i, i + TASK_FILE_READ_CONCURRENCY);
			const changed = await Promise.all(
				batch.map(async ([path, time]) => {
					const info = await stat(path).catch(() => null);
					return info?.ctimeMs !== time;
				}),
			);
			if (changed.includes(true)) return this.readWorkingCopyTaskLists();
		}
		for (const task of locked) {
			const { filePath, fileRevision } = task;
			if (!filePath || !fileRevision || getRevision(await Bun.file(filePath).text()) !== fileRevision)
				return this.readWorkingCopyTaskLists();
		}
		return (await scan.directoriesUnchanged()) ? scan : this.readWorkingCopyTaskLists();
	}

	private async withTaskFileReadSlot<T>(read: () => Promise<T>): Promise<T> {
		if (this.activeTaskFileReads < TASK_FILE_READ_CONCURRENCY) {
			this.activeTaskFileReads++;
		} else {
			await new Promise<void>((resolve) => this.pendingTaskFileReads.push(resolve));
		}

		try {
			return await read();
		} finally {
			const next = this.pendingTaskFileReads.shift();
			if (next) {
				// Transfer this slot directly to the next reader before it resumes.
				next();
			} else {
				this.activeTaskFileReads--;
			}
		}
	}

	/** Re-read for freshness, but only reparse when the exact text changed. */
	private async readParsedTaskFile(filepath: string, cacheEpoch = this.taskParseCacheEpoch): Promise<Task> {
		const cacheKey = resolve(filepath);
		const generation = ++this.taskFileReadGeneration;
		if (cacheEpoch === this.taskParseCacheEpoch) {
			this.taskFileReadGenerations.set(cacheKey, generation);
		}
		const content = await this.withTaskFileReadSlot(async () => await Bun.file(filepath).text());
		const cached = this.parsedTaskFiles.get(cacheKey);
		if (cached?.content === content) {
			return structuredClone(cached.task);
		}

		const parsed = parseTaskSummary(content);
		if (cacheEpoch === this.taskParseCacheEpoch && this.taskFileReadGenerations.get(cacheKey) === generation) {
			this.parsedTaskFiles.set(cacheKey, { content, task: parsed });
		}
		// Task consumers mutate nested lists while preparing edits and branch metadata.
		return structuredClone(parsed);
	}

	async readActiveTaskFile(filepath: string): Promise<Task> {
		return this.readTaskFile(filepath, this.taskParseCacheEpoch, true);
	}

	private async readTaskFile(
		filepath: string,
		cacheEpoch: number,
		normalize: boolean,
		changeTimes?: TaskChangeTimes,
	): Promise<Task> {
		const metadata = stat(filepath);
		// Record the version before reading the text, including for files the parser skips.
		if (changeTimes) changeTimes.set(filepath, (await metadata).ctimeMs);
		const [task, info] = await Promise.all([this.readParsedTaskFile(filepath, cacheEpoch), metadata]);
		return { ...(normalize ? normalizeTaskIdentity(task) : task), filePath: filepath, lastModified: info.mtime };
	}

	private async readTaskFiles(
		directory: string,
		files: string[],
		options: { normalizeIdentity: boolean; debugLabel: string; changeTimes?: TaskChangeTimes },
		cacheEpoch = this.taskParseCacheEpoch,
	): Promise<Task[]> {
		const directoryPath = resolve(directory);
		const livePaths = new Set(files.map((file) => resolve(directory, file)));
		if (cacheEpoch === this.taskParseCacheEpoch) {
			const trackedPaths = new Set([...this.parsedTaskFiles.keys(), ...this.taskFileReadGenerations.keys()]);
			for (const trackedPath of trackedPaths) {
				if (dirname(trackedPath) === directoryPath && !livePaths.has(trackedPath)) {
					this.parsedTaskFiles.delete(trackedPath);
					this.taskFileReadGenerations.delete(trackedPath);
				}
			}
		}

		const tasks = new Array<Task | undefined>(files.length);
		let nextIndex = 0;
		const worker = async () => {
			while (nextIndex < files.length) {
				const index = nextIndex++;
				const file = files[index];
				if (!file) continue;
				const filepath = join(directory, file);
				try {
					tasks[index] = await this.readTaskFile(filepath, cacheEpoch, options.normalizeIdentity, options.changeTimes);
				} catch (error) {
					if (options.changeTimes && !options.changeTimes.has(filepath)) options.changeTimes.set(filepath, null);
					if (process.env.DEBUG) {
						console.error(`Failed to parse ${options.debugLabel} ${filepath}`, error);
					}
				}
			}
		};

		await Promise.all(Array.from({ length: Math.min(TASK_FILE_READ_CONCURRENCY, files.length) }, () => worker()));
		return tasks.filter((task): task is Task => task !== undefined);
	}

	/** The files in a folder whose name starts with the configured task prefix. A folder that cannot be read has none. */
	private async listTaskFileNames(directory: string): Promise<string[]> {
		const config = await this.loadConfig();
		const taskPrefix = (config?.prefixes?.task ?? "task").toLowerCase();
		return listMatchingFiles(directory, buildGlobPattern(taskPrefix)).catch(() => []);
	}

	async listTasks(changeTimes?: TaskChangeTimes): Promise<Task[]> {
		const cacheEpoch = this.taskParseCacheEpoch;
		let tasksDir: string;
		try {
			tasksDir = this.tasksDir;
		} catch (_error) {
			return [];
		}

		const tasks = await this.readTaskFiles(
			tasksDir,
			await this.listTaskFileNames(tasksDir),
			{
				normalizeIdentity: true,
				debugLabel: "task file",
				changeTimes,
			},
			cacheEpoch,
		);

		return sortByTaskId(tasks);
	}

	/**
	 * Every archived task in the working copy. This is the one place archived tasks are loaded:
	 * whatever needs archived tasks calls it, so they all see the same directories. Code that needs
	 * only the file names, such as the task ID step, lists those directories itself and loads nothing.
	 */
	async listArchivedTasks(
		scope: "all" | "completed" | "archived" = "all",
		changeTimes?: TaskChangeTimes,
	): Promise<Task[]> {
		const cacheEpoch = this.taskParseCacheEpoch;
		let archivedTaskDirs: string[];
		try {
			archivedTaskDirs = await this.getArchivedTaskDirs(scope);
		} catch (_error) {
			return [];
		}

		const tasks: Task[] = [];
		for (const directory of archivedTaskDirs) {
			tasks.push(
				...(await this.readTaskFiles(
					directory,
					await this.listTaskFileNames(directory),
					{ normalizeIdentity: false, debugLabel: "archived task file", changeTimes },
					cacheEpoch,
				)),
			);
		}

		return sortByTaskId(tasks);
	}

	async archiveDraft(draftId: string): Promise<{ sourcePath: string; targetPath: string } | null> {
		return this.moveDraftFile(draftId, "active");
	}

	async restoreDraft(draftId: string): Promise<{ sourcePath: string; targetPath: string } | null> {
		return this.moveDraftFile(draftId, "archived");
	}

	private async moveDraftFile(draftId: string, source: "active" | "archived") {
		// Whole-file operation: the argument names the file to move, so filename binding is the
		// identity that matters and frontmatter equivalence is not required. The draft lock spans
		// read-copy-unlink so a concurrent edit cannot be archived in pre-edit form or lost.
		const sourcePath =
			source === "active" ? await this.resolveDraftFilePath(draftId) : await this.resolveArchivedDraftFilePath(draftId);
		if (!sourcePath) return null;
		const canonicalId = extractDraftIdFromFilename(basename(sourcePath));
		if (!canonicalId) return null;
		const draftsDir = source === "active" ? this.archiveDraftsDir : this.draftsDir;

		return await this.withDraftLock({ filePath: sourcePath, canonicalId }, async () => {
			const targetPath = join(draftsDir, basename(sourcePath));
			const content = await Bun.file(sourcePath).text();
			await this.withRecordMove(async () => {
				await writeRecordFile(this, targetPath, content);
				await unlink(sourcePath);
			});
			return { sourcePath, targetPath };
		});
	}

	/**
	 * Parses one exact draft file path without identity validation; whole-file operations
	 * (archive/promote) are bound by filename and must tolerate frontmatter drift.
	 */
	async loadDraftFromFile(filePath: string): Promise<Task | null> {
		try {
			const task = normalizeTaskIdentity(parseTask(await Bun.file(filePath).text()));
			return { ...task, filePath };
		} catch {
			return null;
		}
	}

	/** Publish the new identity before removing the exact file we read. Both
	 * directions use the same move lock so readers never accept both copies. */
	async moveTaskBetweenStates(source: Task, next: Task, destination: "task" | "draft"): Promise<string> {
		const path = source.filePath;
		const record = `${destination === "draft" ? "Task" : "Draft"} ${source.id}`;
		if (!path) throw new RecordChangedError(record);
		return this.withRecordMove(async () => {
			const content = await Bun.file(path).text();
			const fileRevision = getRevision(content);
			assertRevision(record, fileRevision, source.fileRevision);
			next.filePath = undefined;
			const saved = destination === "draft" ? await this.saveDraft(next, content) : await this.saveTask(next, content);
			try {
				assertRevision(record, getRevision(await Bun.file(path).text()), fileRevision);
				await unlink(path);
			} catch (error) {
				try {
					if (getRevision(await Bun.file(saved).text()) !== next.fileRevision) throw new Error(`${saved} has changed.`);
					await unlink(saved);
				} catch (cleanupError) {
					const failure =
						destination === "draft"
							? attachMutationState(error, "demotionState", "partial")
							: new Error(
									`Could not finish promotion. Check the original draft at ${path} and the new task at ${saved}.`,
								);
					failure.cause = cleanupError;
					throw failure;
				}
				throw error;
			}
			return saved;
		});
	}

	// Draft operations
	/**
	 * Write a draft. A draft that was read (with `filePath`) is written back into its own folder, so an
	 * archived draft stays archived; a draft without `filePath` is created in the drafts folder.
	 */
	async saveDraft(task: Task, sourceContent?: string): Promise<string> {
		const { id: draftId, filePath: filepath, loadedFromPath } = await this.resolveTaskWriteTarget(task, true);
		const originalFile = loadedFromPath ? Bun.file(loadedFromPath) : undefined;
		const originalContent = sourceContent ?? ((await originalFile?.exists()) ? await originalFile?.text() : undefined);
		if (loadedFromPath) {
			const fileRevision = originalContent ? getRevision(originalContent) : undefined;
			assertRevision(`Draft ${task.id}`, fileRevision, task.fileRevision);
		}
		normalizeRecordTimestamps(task);
		// Normalize the draft ID to uppercase before serialization
		const content = serializeTask({ ...task, id: draftId }, originalContent);

		await writeRecordFile(
			this,
			filepath,
			content,
			recordSource(loadedFromPath, originalContent, "Draft", task.id, task.fileRevision),
		);
		task.fileRevision = getRevision(content);
		return filepath;
	}

	async loadDraft(draftId: string): Promise<Task | null> {
		return this.readDraft(draftId, "active");
	}

	async loadArchivedDraft(draftId: string): Promise<Task | null> {
		return this.readDraft(draftId, "archived");
	}

	private async readDraft(draftId: string, source: "active" | "archived"): Promise<Task | null> {
		try {
			const filePath =
				source === "archived"
					? await this.resolveArchivedDraftFilePath(draftId)
					: await this.resolveDraftFilePath(draftId);
			if (!filePath) return null;
			const draft = await this.loadDraftFromFile(filePath);
			return draft && source === "archived" ? { ...draft, source } : draft;
		} catch (error) {
			if (isAmbiguousIdError(error)) throw error;
			return null;
		}
	}

	async listDrafts(): Promise<Task[]> {
		return this.readDraftList("active", "all");
	}

	/** A damaged file must not hide healthy drafts from interactive selection. */
	async listHealthyDrafts(): Promise<Task[]> {
		return this.readDraftList("active", "healthy");
	}

	async listArchivedDrafts(): Promise<Task[]> {
		return this.readDraftList("archived", "healthy");
	}

	private async scanDraftFiles(cwd: string): Promise<string[]> {
		return Array.fromAsync(new Bun.Glob(buildGlobPattern("draft")).scan({ cwd, followSymlinks: true }));
	}

	private async readDraftList(source: "active" | "archived", mode: "all" | "healthy"): Promise<Task[]> {
		try {
			const dir = source === "archived" ? this.archiveDraftsDir : this.draftsDir;
			const files = await this.scanDraftFiles(dir);
			if (mode === "healthy") files.sort();
			const tasks: Task[] = [];
			for (const file of files) {
				try {
					const filePath = join(dir, file);
					const task = normalizeTaskIdentity(parseTask(await Bun.file(filePath).text()));
					tasks.push(source === "archived" ? { ...task, filePath, source } : { ...task, filePath });
				} catch {
					if (mode === "all") return [];
				}
			}
			return sortByTaskId(tasks);
		} catch {
			return [];
		}
	}

	/**
	 * The single validation authority for one draft file: parse it and require its frontmatter
	 * id to agree with its filename under the loose matching rules. Throws with actionable
	 * context when the file is damaged or its identity drifted.
	 */
	async draftReferenceFromPath(filePath: string): Promise<DraftFileReference & { task: Task }> {
		const filename = basename(filePath);
		let task: Task;
		try {
			task = normalizeTaskIdentity(parseTask(await Bun.file(filePath).text()));
		} catch {
			throw new DraftParseError(filename);
		}
		const canonicalId = extractDraftIdFromFilename(filename);
		if (!canonicalId || !draftIdsMatchLoosely(task.id, filename)) {
			throw new DraftIdentityError(filename, task.id, canonicalId);
		}
		return { filePath, canonicalId, task: { ...task, filePath } };
	}

	/**
	 * Resolve a user-supplied draft id to a validated reference. Candidate filenames are matched
	 * by exact prefix and loose numeric rules together, so duplicate numeric identities fail
	 * closed; only the matched file is parsed.
	 */
	async resolveDraftReference(draftId: string): Promise<(DraftFileReference & { task: Task }) | null> {
		const filePath = await this.resolveDraftFilePath(draftId);
		if (!filePath) return null;
		return await this.draftReferenceFromPath(filePath);
	}

	/**
	 * Every draft file in the drafts folder and in the archive whose name claims this draft ID, by
	 * the matching rules draft commands use. A damaged file still claims the ID in its name.
	 */
	async listDraftFilesClaiming(draftId: string): Promise<string[]> {
		const [active, archived] = await Promise.all([
			this.draftFilesClaimingIn(this.draftsDir, draftId),
			this.draftFilesClaimingIn(this.archiveDraftsDir, draftId),
		]);
		return [...active, ...archived];
	}

	/** The draft files in one folder whose names claim the ID: exact prefix and loose numeric matches together. */
	private async draftFilesClaimingIn(directory: string, draftId: string): Promise<string[]> {
		let files: string[] = [];
		try {
			files = await Array.fromAsync(
				new Bun.Glob(buildGlobPattern("draft")).scan({ cwd: directory, followSymlinks: true }),
			);
		} catch {
			return [];
		}
		const normalizedId = normalizeId(draftId, "draft");
		const candidates = new Set(
			files
				.filter((f) => filenameMatchesId(f, idForFilename(normalizedId)))
				.concat(files.filter((f) => draftIdsMatchLoosely(draftId, f))),
		);
		return [...candidates].sort().map((filename) => join(directory, filename));
	}

	private async resolveDraftFilePathInDirectory(directory: string, draftId: string): Promise<string | null> {
		const matches = await this.draftFilesClaimingIn(directory, draftId);
		if (matches.length > 1) {
			throw new AmbiguousIdError(
				"Draft",
				normalizeId(draftId, "draft"),
				matches.map((match) => basename(match)),
				"Rename one file to a distinct numeric id, then make its frontmatter agree.",
			);
		}
		return matches.at(0) ?? null;
	}

	/**
	 * Filename-bound resolution for whole-file operations (archive, promote). These move or
	 * delete the matched file itself, so frontmatter equivalence does not apply; duplicate
	 * numeric identities still fail closed.
	 */
	async resolveDraftFilePath(draftId: string): Promise<string | null> {
		return await this.resolveDraftFilePathInDirectory(this.draftsDir, draftId);
	}

	async resolveArchivedDraftFilePath(draftId: string): Promise<string | null> {
		return await this.resolveDraftFilePathInDirectory(this.archiveDraftsDir, draftId);
	}

	private async listArchivedDraftFilenames(): Promise<string[]> {
		try {
			const archiveDraftsDir = this.archiveDraftsDir;
			return (await this.scanDraftFiles(archiveDraftsDir)).sort();
		} catch {
			return [];
		}
	}

	/**
	 * Every draft ID in use: the stored ID of each draft that can be read and the ID each draft
	 * file claims through its name (across both active and archived drafts). A file that cannot be
	 * parsed still reserves the number in its name, and does not hide the stored IDs of the files
	 * that can be read.
	 */
	async listOccupiedDraftIds(): Promise<string[]> {
		const [drafts, archivedDrafts, filenames, archivedFilenames] = await Promise.all([
			this.listHealthyDrafts(),
			this.listArchivedDrafts(),
			this.listDraftFilenames(),
			this.listArchivedDraftFilenames(),
		]);
		const idsFromFileNames = [...filenames, ...archivedFilenames]
			.map(extractDraftIdFromFilename)
			.filter((id): id is string => id !== null);
		return [...drafts.map((draft) => draft.id), ...archivedDrafts.map((draft) => draft.id), ...idsFromFileNames];
	}

	async listDraftFilenames(unreadable?: string[]): Promise<string[]> {
		const draftsDir = this.draftsDir;
		try {
			return (await this.scanDraftFiles(draftsDir)).sort();
		} catch (error) {
			// A fresh checkout can lack the empty drafts folder. Other scan failures still need review.
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") unreadable?.push(draftsDir);
			return [];
		}
	}

	/**
	 * Draft identity findings for doctor: duplicate numeric identities (filename-derived, so
	 * unparsable files count), drifted frontmatter-vs-filename records, and unreadable files.
	 */
	async diagnoseDraftIdentity(): Promise<DraftIdentityFindings> {
		const unreadableDirectories: string[] = [];
		const filenames = await this.listDraftFilenames(unreadableDirectories);
		const duplicates = findDuplicateDraftFilenameGroups(filenames).map((paths) => ({
			id: extractDraftIdFromFilename(paths[0] ?? "") ?? "",
			paths,
		}));
		const draftsDir = this.draftsDir;
		const unreadable: string[] = [...unreadableDirectories];
		const drifted: Array<{ path: string; frontmatterId: string; filenameId: string }> = [];
		for (const filename of filenames) {
			let parsed: Task | null;
			try {
				parsed = normalizeTaskIdentity(parseTask(await Bun.file(join(draftsDir, filename)).text()));
			} catch {
				unreadable.push(filename);
				continue;
			}
			const declaredId = extractDraftIdFromFilename(filename);
			if (!declaredId || !draftIdsMatchLoosely(parsed.id, filename)) {
				drifted.push({ path: filename, frontmatterId: parsed.id, filenameId: declaredId ?? "(unreadable)" });
			}
		}
		return { duplicates, unreadable, drifted };
	}

	/** The filename for a new document or decision. A leading dot, as in ".NET guide", is left out,
	 * because it would hide the file from every list. */
	private newContentRecordName(title: string): string {
		return `${this.sanitizeFilename(title).replace(/^[.-]+/, "") || "untitled"}.md`;
	}

	/** A generated name has no identity role. Claim it with an exclusive write,
	 * even after checking for an available suffix under the allocation lock. */
	private async availableName(directory: string, preferred: string): Promise<string> {
		const name = requireRecordFilename(preferred, "Record");
		const stem = name.slice(0, -3);
		for (let number = 1; ; number++) {
			const candidate = number === 1 ? name : `${stem}-${number}${name.slice(-3)}`;
			try {
				await lstat(join(directory, candidate));
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT") return candidate;
				throw error;
			}
		}
	}

	/**
	 * Save a decision at its original path, including after a title edit.
	 *
	 * An archived decision is refused here as well as by core, which answers the user. This save
	 * writes in the decisions folder only, so it would leave the archived file where it is and write a
	 * second file for the same ID.
	 */
	async saveDecision(decision: Decision): Promise<{ filepath: string; movedFrom: string | undefined }> {
		const root = resolve(this.devkitDir);
		if (decision.recordSource)
			throw new Error(`Decision ${decision.id} belongs to ${decision.recordSource.branch} and is read-only here.`);
		if (decision.archived) {
			throw new Error(`Cannot save decision ${decision.id}: it is archived, and archived decisions are read-only.`);
		}
		if (/[\\/]/.test(decision.id)) throw new Error("Decision ID must not contain a folder separator.");
		const decisionsDir = this.decisionsDir;
		const loadedFromPath = decision.path ? this.contentRecordFilePath("decision", decision) : undefined;
		const filepath =
			loadedFromPath ??
			join(decisionsDir, await this.availableName(decisionsDir, this.newContentRecordName(decision.title)));
		// Keep a BOM and refuse invalid UTF-8 rather than silently replacing bytes during a save.
		const bytes = loadedFromPath ? await readFile(loadedFromPath) : undefined;
		const originalContent = bytes?.toString("utf8");
		if (bytes && !bytes.equals(Buffer.from(originalContent ?? "", "utf8"))) {
			throw new Error(`Cannot save ${decision.id}: its file is not valid UTF-8 text.`);
		}

		if (originalContent !== undefined && !decisionIdsEqual(parseDecision(originalContent).id, decision.id)) {
			throw new Error(`Cannot save ${decision.id}. The file at ${decision.path} has a different ID.`);
		}
		const content = serializeDecision(decision, originalContent);
		const movedFrom = await writeRecordFile(
			this,
			filepath,
			content,
			recordSource(loadedFromPath, originalContent, "Decision", decision.id, decision.revision),
		);
		decision.revision = getRevision(content);
		await this.publishWrite({ kind: "decision", root, id: decision.id });

		return { filepath, movedFrom };
	}

	/**
	 * Loads a decision from the decisions folder by ID. The content store uses it to read back a
	 * decision that changed. It does not look at the archive: to resolve an ID a user gave, call
	 * `Core.getDecision`, which fails closed when an archived file claims the same ID.
	 */
	async loadDecision(decisionId: string): Promise<Decision | null> {
		return findDecisionById(await this.listDecisions(), decisionId, (candidate) =>
			this.contentRecordProjectPath("decision", candidate),
		);
	}

	// Document operations
	/**
	 * Saves a document under the docs folder. `movedFrom` is the previous path of its file when the
	 * save renamed or moved it.
	 *
	 * An archived document is refused here as well as by core, which answers the user. This save
	 * writes under the docs folder only, so it would leave the archived file where it is and write a
	 * second file for the same ID.
	 */
	async saveDocument(
		document: Document,
		subPath = "",
	): Promise<{ relativePath: string; movedFrom: string | undefined }> {
		const root = resolve(this.devkitDir);
		if (document.recordSource)
			throw new Error(`Document ${document.id} belongs to ${document.recordSource.branch} and is read-only here.`);
		if (document.kind === "file") throw new Error("A Markdown file must be edited at its existing path.");
		if (document.archived) {
			throw new Error(`Cannot save document ${document.id}: it is archived, and archived documents are read-only.`);
		}
		const docsDir = this.docsDir;
		if (/[\\/]/.test(document.id)) throw new Error("Document ID must not contain a folder separator.");
		document.id = normalizeDocumentId(document.id);
		const normalizedSubPath =
			subPath === getDocumentSubPathFromRelativePath(document.path) ? subPath : normalizeDocumentSubPath(subPath);
		const loadedFromPath = document.path ? this.contentRecordFilePath("document", document) : undefined;
		const directory = join(docsDir, normalizedSubPath);
		const filename = loadedFromPath
			? basename(loadedFromPath)
			: await this.availableName(directory, this.newContentRecordName(document.title));
		const relativePath = normalizedSubPath ? `${normalizedSubPath}/${filename}` : filename;
		const filepath = join(directory, filename);
		const originalContent = loadedFromPath ? await this.readDocumentSource(document) : undefined;
		if (
			originalContent !== undefined &&
			!documentIdsEqual(parseDocument(originalContent, document.path).id, document.id)
		) {
			throw new Error(`Cannot save ${document.id}. The file at ${document.path} has a different ID.`);
		}

		normalizeRecordTimestamps(document);
		const content = serializeDocument(document, originalContent);
		const movedFrom = await writeRecordFile(
			this,
			filepath,
			content,
			recordSource(loadedFromPath, originalContent, "Document", document.id, document.revision),
		);

		document.path = relativePath;
		document.revision = getRevision(content);
		await this.publishWrite({ kind: "document", root, id: document.id });
		return { relativePath, movedFrom };
	}

	async adoptDocumentFile(
		source: MarkdownDocumentFile,
		id: string,
		edits: { title?: string; labels?: string[] },
		expectedRevision?: string,
	): Promise<ManagedDocument> {
		const path = this.contentRecordFilePath("document", source);
		const before = await this.readDocumentSource(source);
		if (expectedRevision && getRevision(before) !== expectedRevision)
			throw new Error(`${source.path} changed after review.`);
		const after = addDocumentIdentity(before, id, edits);
		const result = parseDocument(after, source.path);
		if (result.kind === "file" || result.id !== id) throw new Error(`Cannot assign ${id} to ${source.path}.`);
		if ((await this.readDocumentSource(source)) !== before)
			throw new Error(`${source.path} changed during adoption. Review it and retry.`);
		await writeRecordFile(this, path, after, {
			path,
			record: source.path,
			revision: expectedRevision ?? source.revision ?? getRevision(before),
		});
		return result;
	}

	/** The folders of all tasks and drafts, including completed and archived work. */
	private async taskAndDraftFolders() {
		return [
			{ directory: this.tasksDir, draft: false },
			{ directory: this.completedTasksDir, draft: false },
			{ directory: this.archiveTasksDir, draft: false },
			{ directory: this.draftsDir, draft: true },
			{ directory: this.archiveDraftsDir, draft: true },
		];
	}

	/** Find every local task or draft that can survive a move, including completed and archived work.
	 * An unreadable directory cannot be assumed to have no links. */
	async taskFilesForRecordMove(options: { skipUnreadableDirectories?: boolean } = {}) {
		const prefix = (await this.loadConfig())?.prefixes?.task ?? "task";
		const files: { path: string; draft: boolean }[] = [];
		for (const { directory, draft } of await this.taskAndDraftFolders()) {
			const pattern = buildGlobPattern(draft ? "draft" : prefix.toLowerCase());
			try {
				for (const name of await listMatchingFiles(directory, pattern)) {
					files.push({ path: join(directory, name), draft });
				}
			} catch (error) {
				const code = (error as NodeJS.ErrnoException).code;
				if (code === "ENOENT") continue;
				if (
					options.skipUnreadableDirectories &&
					(code === "EACCES" || code === "EPERM" || code === "ENOTDIR" || code === "EBUSY")
				)
					continue;
				throw error;
			}
		}
		return files;
	}

	private async finishRecordMove(
		links: RecordMoveLinks,
		from: string | undefined,
		bytes: Buffer | undefined,
		destination: { path: string; content: string; created: boolean },
	) {
		async function checkDestination() {
			if ((await readFile(destination.path, "utf8")) !== destination.content) {
				throw new IncompleteMoveError(
					`The destination changed during the move. Check both copies before retrying: ${destination.path}`,
				);
			}
		}

		try {
			await links.updateLinks(async () => {
				await checkDestination();
				if (!from || !bytes) return;
				if (!(await readFile(from)).equals(bytes)) throw new Error("The source changed during the move. Try again.");
				await unlink(from);
			});
		} catch (error) {
			if (destination.created && !(error instanceof IncompleteMoveError)) {
				await checkDestination();
				await unlink(destination.path);
			}
			throw error;
		}
	}

	/** Publish at the destination before consuming the exact source. The temporary receipt makes an interrupted move retryable across volumes. */
	async moveDecisionToWorkspace(
		record: Decision | null,
		destination: FileSystem,
		workspaceId: string,
		projectId: string,
		links: RecordMoveLinks,
		pending?: Decision,
	): Promise<Decision> {
		let target: string;
		let published: string;
		const from = record ? this.contentRecordFilePath("decision", record) : undefined;
		const bytes = from ? await readFile(from) : undefined;
		const sourceHash = bytes && createHash("sha256").update(bytes).digest("hex");
		if (pending) {
			if (sourceHash && pending.pendingPromotion?.sourceHash !== sourceHash)
				throw new Error(
					`The project decision changed after promotion began. Compare it with workspace ${workspaceId} before finishing the move.`,
				);
			target = destination.contentRecordFilePath("decision", pending);
			published = await readFile(target, "utf8");
		} else {
			if (!record || !bytes || !from) throw new Error("A new promotion needs a project decision.");
			const original = decodeUtf8(bytes);
			const header = markdownHeader(original);
			if (!header) throw new Error(`Decision ${record.id} has no readable front matter.`);
			published =
				patchFrontmatter(header, {
					id: workspaceId,
					source_project: projectId,
					source_decision: record.id,
					source_question: links.sourceQuestion,
					promotion_pending: {
						sourceHash,
						sourceFile: basename(from),
						...(links.linkHashes && { linkHashes: links.linkHashes }),
					},
				}) + links.rewriteBody(original.slice(header.length));
			const name = await destination.availableName(destination.decisionsDir, basename(from));
			target = join(destination.decisionsDir, name);
			await writeRecordFile(destination, target, published);
		}
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: !pending });
		return { ...parseDecision(published), path: basename(target) };
	}

	/** The source removal (and its configured Git commit) have succeeded, so the destination can forget the receipt. */
	private async finishRecordPromotion(target: string): Promise<string> {
		const published = await readFile(target, "utf8");
		const header = markdownHeader(published);
		const final = patchFrontmatter(header, { promotion_pending: undefined }) + published.slice(header.length);
		await writeRecordFile(this, target, final, {
			path: target,
			record: basename(target),
			revision: getRevision(published),
		});
		return final;
	}

	async finishDecisionPromotion(decision: Decision): Promise<Decision> {
		const target = this.contentRecordFilePath("decision", decision);
		const final = await this.finishRecordPromotion(target);
		return { ...parseDecision(final), path: decision.path };
	}

	/** Move a workspace decision down into a mounted project's decisions store and remove the workspace copy atomically. */
	async moveDecisionFromWorkspace(
		record: Decision,
		destination: FileSystem,
		projectDecisionId: string,
		links: RecordMoveLinks,
	): Promise<Decision> {
		const from = this.contentRecordFilePath("decision", record);
		const bytes = await readFile(from);
		const original = decodeUtf8(bytes);
		const header = markdownHeader(original);
		if (!header) throw new Error(`Decision ${record.id} has no readable front matter.`);
		const published =
			patchFrontmatter(header, {
				id: projectDecisionId,
				source_project: undefined,
				source_decision: undefined,
				promotion_pending: undefined,
				source_question: links.sourceQuestion,
			}) + links.rewriteBody(original.slice(header.length));
		const name = await destination.availableName(destination.decisionsDir, basename(from));
		const target = join(destination.decisionsDir, name);
		await writeRecordFile(destination, target, published);
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: true });
		return { ...parseDecision(published), path: basename(target) };
	}

	/** Publish a managed document at the workspace destination before consuming the project source. */
	async moveDocumentToWorkspace(
		record: ManagedDocument | null,
		destination: FileSystem,
		workspaceId: string,
		projectId: string,
		links: RecordMoveLinks,
		pending?: ManagedDocument,
	): Promise<ManagedDocument> {
		let target: string;
		let targetRelativePath: string;
		let published: string;
		const from = record ? this.contentRecordFilePath("document", record) : undefined;
		const bytes = from ? await readFile(from) : undefined;
		const sourceHash = bytes && createHash("sha256").update(bytes).digest("hex");
		if (pending) {
			if (sourceHash && pending.pendingPromotion?.sourceHash !== sourceHash) {
				throw new Error(
					`The project document changed after promotion began. Compare it with workspace ${workspaceId} before finishing the move.`,
				);
			}
			target = destination.contentRecordFilePath("document", pending);
			targetRelativePath = normalizeDocumentRelativePath(pending.path ?? basename(target));
			published = await readFile(target, "utf8");
		} else {
			if (!record || !bytes || !from) throw new Error("A new promotion needs a project document.");
			const original = decodeUtf8(bytes);
			const header = markdownHeader(original);
			const sourceRelative = normalizeDocumentRelativePath(record.path ?? basename(from));
			const slashIndex = sourceRelative.lastIndexOf("/");
			const subPath = slashIndex > 0 ? sourceRelative.slice(0, slashIndex) : "";
			if (header) {
				const rawSuffix = original.slice(header.length);
				published =
					patchFrontmatter(header, {
						id: workspaceId,
						source_project: projectId,
						source_document: record.id,
						promotion_pending: {
							sourceHash,
							sourceFile: sourceRelative,
							...(links.linkHashes && { linkHashes: links.linkHashes }),
						},
					}) + links.rewriteBody(rawSuffix);
			} else {
				published = serializeDocument({
					...record,
					id: workspaceId,
					rawContent: links.rewriteBody(record.rawContent),
					sourceProject: projectId,
					sourceDocumentId: record.id,
					pendingPromotion: {
						sourceHash: sourceHash ?? "",
						sourceFile: sourceRelative,
						...(links.linkHashes && { linkHashes: links.linkHashes }),
					},
				});
			}
			const name = await destination.availableName(join(destination.docsDir, subPath), basename(from));
			targetRelativePath = subPath ? `${subPath}/${name}` : name;
			target = join(destination.docsDir, ...targetRelativePath.split("/"));
			await writeRecordFile(destination, target, published);
		}
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: !pending });
		const parsed = parseDocument(published, targetRelativePath);
		if (parsed.kind === "file") throw new Error(`Moved document ${workspaceId} lost its managed identity.`);
		return { ...parsed, path: targetRelativePath };
	}

	/** Clear promotion_pending once source removal (and any configured Git commit) has succeeded. */
	async finishDocumentPromotion(document: ManagedDocument): Promise<ManagedDocument> {
		const target = this.contentRecordFilePath("document", document);
		const final = await this.finishRecordPromotion(target);
		const parsed = parseDocument(final, document.path);
		if (parsed.kind === "file") throw new Error(`Document ${document.id} lost its managed identity.`);
		return { ...parsed, path: document.path };
	}

	/** Move a workspace managed document down into a mounted project's docs store atomically. */
	async moveDocumentFromWorkspace(
		record: ManagedDocument,
		destination: FileSystem,
		projectDocId: string,
		links: RecordMoveLinks,
	): Promise<ManagedDocument> {
		const from = this.contentRecordFilePath("document", record);
		const bytes = await readFile(from);
		const original = decodeUtf8(bytes);
		const header = markdownHeader(original);
		const sourceRelative = normalizeDocumentRelativePath(record.path ?? basename(from));
		const slashIndex = sourceRelative.lastIndexOf("/");
		const subPath = slashIndex > 0 ? sourceRelative.slice(0, slashIndex) : "";
		let published: string;
		if (header) {
			const rawSuffix = original.slice(header.length);
			published =
				patchFrontmatter(header, {
					id: projectDocId,
					source_project: undefined,
					source_document: undefined,
					promotion_pending: undefined,
				}) + links.rewriteBody(rawSuffix);
		} else {
			published = serializeDocument({
				...record,
				id: projectDocId,
				rawContent: links.rewriteBody(record.rawContent),
				sourceProject: undefined,
				sourceDocumentId: undefined,
				pendingPromotion: undefined,
			});
		}
		const name = await destination.availableName(join(destination.docsDir, subPath), basename(from));
		const targetRelativePath = subPath ? `${subPath}/${name}` : name;
		const target = join(destination.docsDir, ...targetRelativePath.split("/"));
		await writeRecordFile(destination, target, published);
		await this.finishRecordMove(links, from, bytes, { path: target, content: published, created: true });
		const parsed = parseDocument(published, targetRelativePath);
		if (parsed.kind === "file") throw new Error(`Document ${projectDocId} lost its managed identity.`);
		return { ...parsed, path: targetRelativePath };
	}

	async readDocumentSource(document: Document): Promise<string> {
		const bytes = await readFile(this.contentRecordFilePath("document", document));
		return decodeUtf8(bytes);
	}

	async setDocumentExcluded(document: Document, excluded: boolean): Promise<Document> {
		const path = this.contentRecordFilePath("document", document);
		const before = await this.readDocumentSource(document);
		const current = parseDocument(before, document.path);
		if (current.kind !== document.kind || current.id !== document.id)
			throw new Error("The document identity changed. Review it before editing.");
		if (Boolean(current.excludedFromDevKit) === excluded) return current;
		const after = setDocumentExclusion(before, excluded);
		const updated = parseDocument(after, document.path);
		if (Boolean(updated.excludedFromDevKit) !== excluded || (await this.readDocumentSource(document)) !== before)
			throw new Error("The document changed. Review it before editing.");
		await writeRecordFile(this, path, after, {
			path,
			record: document.path ?? basename(path),
			revision: document.revision ?? getRevision(before),
		});
		return updated;
	}

	async updateDocumentFile(
		document: MarkdownDocumentFile,
		changes: { title?: string; content?: string },
	): Promise<Document> {
		const original = await this.readDocumentSource(document);
		const current = parseDocument(original, document.path);
		if (current.kind !== "file") throw new Error("This file now belongs to a managed document.");
		const updated = updateMarkdownFile(original, current.title, changes);
		const filePath = this.contentRecordFilePath("document", document);
		if (updated !== original)
			await writeRecordFile(this, filePath, updated, {
				path: filePath,
				record: document.path,
				revision: document.revision ?? getRevision(original),
			});
		return parseDocument(updated, document.path);
	}

	/**
	 * Lists the decisions in the decisions folder, skipping files that cannot be read or parsed and
	 * collecting their file names in `unreadable`. Archived decisions are not part of this list; see
	 * {@link listArchivedDecisions}.
	 */
	async listDecisions(unreadable?: string[]): Promise<Decision[]> {
		return await this.readDecisionsIn(this.decisionsDir, unreadable);
	}

	/** Lists the archived decisions, each marked `archived`. Their `path` is a file name in the archive. */
	async listArchivedDecisions(unreadable?: string[]): Promise<Decision[]> {
		const decisions = await this.readDecisionsIn(this.archiveDecisionsDir, unreadable);
		return decisions.map((decision) => ({ ...decision, archived: true }));
	}

	/**
	 * Reads the decision files directly inside `directory`. Decisions are stored flat, so no subfolder
	 * is read. The glob skips hidden files, the same rule as `isHiddenName`. `path` on each
	 * decision is its file name.
	 */
	private async readDecisionsIn(directory: string, unreadable?: string[]): Promise<Decision[]> {
		try {
			const decisionFiles = await listMatchingFiles(directory, "*.[mM][dD]");
			const decisions: Decision[] = [];
			for (const file of decisionFiles) {
				try {
					const content = await Bun.file(join(directory, file)).text();
					const decision = parseDecision(content);
					// Keep malformed decision records visible to doctor. An ordinary
					// note without decision metadata is not a decision.
					if (decisionIdKey(decision.id) || decision.title || /^decision-/i.test(file))
						decisions.push({ ...decision, path: file });
				} catch {
					// One malformed file must not hide every other decision from lookups.
					unreadable?.push(file);
				}
			}
			return sortByTaskId(decisions);
		} catch (error) {
			recordUnreadableDirectory(error, unreadable);
			return [];
		}
	}

	/**
	 * Lists the documents in the docs folder, skipping files that cannot be read or parsed and
	 * collecting their paths in `unreadable`. Archived documents are not part of this list; see
	 * {@link listArchivedDocuments}.
	 */
	async listDocuments(unreadable?: string[]): Promise<Document[]> {
		return (await this.readDocumentsUnder(this.docsDir, unreadable)).filter((doc) => !doc.excludedFromDevKit);
	}

	/**
	 * Lists the archived documents, each marked `archived`. `path` on a document and the paths
	 * collected in `unreadable` are relative to the archive folder for documents.
	 */
	async listArchivedDocuments(unreadable?: string[]): Promise<Document[]> {
		return (await this.readDocumentsUnder(this.archiveDocsDir, unreadable)).filter((doc) => !doc.excludedFromDevKit);
	}

	/** Include excluded files for identity checks and selecting versions across branches. */
	async listStoredDocuments(unreadable?: string[]): Promise<Document[]> {
		const [active, archived] = await Promise.all([
			this.readDocumentsUnder(this.docsDir, unreadable),
			this.readDocumentsUnder(this.archiveDocsDir, unreadable),
		]);
		return [...active, ...archived];
	}

	/** Every folder with tasks, drafts or documents, for `readStableDirectories`. */
	async taskAndDocumentFolders(): Promise<string[]> {
		const taskFolders = await this.taskAndDraftFolders();
		return [...taskFolders.map(({ directory }) => directory), ...(await this.documentFolders())];
	}

	/** Every folder with documents, for `readStableDirectories`. The subfolders are included, because a change in one of
	 * them does not change the folder above it. */
	async documentFolders(): Promise<string[]> {
		const active = await this.activeDocumentFolders();
		const archived = await this.findDocumentFiles(this.archiveDocsDir, this.docsDir);
		return [...active, ...archived.folders];
	}

	/** Real paths, including empty folders that can receive their first document while the store is open. */
	async activeDocumentFolders(): Promise<string[]> {
		return (await this.findDocumentFiles(this.docsDir, this.archiveDocsDir)).folders;
	}

	/**
	 * Reads the documents stored under one of the two document folders. `path` on each document is
	 * relative to `directory`. The archive contains only managed records.
	 */
	private async readDocumentsUnder(directory: string, unreadable?: string[]): Promise<Document[]> {
		const archived = directory === this.archiveDocsDir;
		const otherDocumentsDir = archived ? this.docsDir : this.archiveDocsDir;
		const docs: Document[] = [];
		const { files } = await this.findDocumentFiles(directory, otherDocumentsDir, unreadable);
		for (const relativePath of files) {
			try {
				const bytes = await readFile(join(directory, ...relativePath.split("/")));
				const content = decodeUtf8(bytes);
				const document = parseDocument(content, relativePath);
				if (archived && document.kind === "file") continue;
				docs.push(archived ? { ...document, archived: true } : document);
			} catch {
				// One malformed file must not hide every other document from lookups.
				unreadable?.push(relativePath);
			}
		}

		// Sort by title for UI/CLI listing; the path breaks title ties so paged CLI windows never overlap.
		return docs.sort((a, b) => a.title.localeCompare(b.title) || (a.path ?? "").localeCompare(b.path ?? ""));
	}

	/**
	 * Finds the Markdown files under one of the two document folders, as paths relative to
	 * `directory` with forward slashes. Hidden files and folders are skipped, see
	 * `isDocumentFileSelector`. A folder that cannot be read is collected in `unreadable`, as its
	 * relative path. `folders` are the absolute paths of the folders that were searched.
	 *
	 * The rule for folder links: a folder inside `directory` is read under its own path and never
	 * through a link, and a folder outside it is read once.
	 * - A link to a folder inside `directory` is not walked. This covers a shortcut such as
	 *   `shortcut -> a/b/c` and a link that points back at `directory` or at one of its subfolders.
	 *   The document keeps the path of the folder it is really in, which is the path its archive
	 *   destination and a task's `documentation` entry are built from.
	 * - A link to a folder outside `directory` is walked, because that is the only path to the files
	 *   in it. When several links lead to one such folder it is read once, under the shortest path.
	 *   The same set of folders already read ends a link to a folder above `directory`: the walk
	 *   comes back to `directory` itself and does not read it again.
	 * Two different files stay two files, also when both are links to the same target.
	 *
	 * A recursive glob with `followSymlinks` is not used for this, because it returns a file once for
	 * every path that leads to it. One folder link back into the docs folder then lists every
	 * document several times, each ID looks claimed by several files, and every lookup fails as
	 * ambiguous. (While this walk was written, such a glob was also seen to keep following a loop of
	 * two links until a test timed out, but only inside the full test suite. In a fresh process the
	 * same scan returns at once, so that is not the reason given here.)
	 *
	 * A file or folder inside `otherDocumentsDir` is left to the listing of that folder. A link that leads
	 * from one document folder into the other therefore changes nothing about which documents are
	 * archived. No file is dropped from both listings this way: when the two folders are one folder,
	 * or `directory` lies inside the other one, nothing is left out here.
	 */
	private async findDocumentFiles(
		directory: string,
		otherDocumentsDir: string,
		unreadable?: string[],
	): Promise<{ files: string[]; folders: string[] }> {
		const realDirectory = await realpath(directory).catch(() => null);
		const otherRealDirectory = await realpath(otherDocumentsDir).catch(() => null);
		const foreignDirectory =
			realDirectory && otherRealDirectory && !isWithinDirectory(otherRealDirectory, realDirectory)
				? otherRealDirectory
				: null;

		const files: string[] = [];
		const foldersRead = new Set<string>();
		// A queue, so folders are read level by level and the shortest path to a folder comes first.
		const foldersToRead = [""];
		for (let next = 0; next < foldersToRead.length; next += 1) {
			const relativeFolder = foldersToRead[next] ?? "";
			const folder = join(directory, ...relativeFolder.split("/"));
			let entries: Dirent[];
			try {
				const realFolder = await realpath(folder);
				if (foldersRead.has(realFolder)) continue;
				if (foreignDirectory && isWithinDirectory(foreignDirectory, realFolder)) continue;
				foldersRead.add(realFolder);
				entries = await listCompletely(() => readdir(folder, { withFileTypes: true }));
			} catch (error) {
				// A folder that cannot be read is reported and never taken for an empty one. A folder
				// that does not exist has nothing in it. The empty path stands for `directory` itself.
				if ((error as NodeJS.ErrnoException).code !== "ENOENT") unreadable?.push(relativeFolder);
				continue;
			}
			// Sorted, so that of two equally short paths to one folder the same one is taken every time.
			for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
				if (isHiddenName(entry.name)) continue;
				const relativePath = relativeFolder ? `${relativeFolder}/${entry.name}` : entry.name;
				const path = join(folder, entry.name);
				const linkTarget = entry.isSymbolicLink() ? await realpath(path).catch(() => null) : null;
				if (linkTarget && foreignDirectory && isWithinDirectory(foreignDirectory, linkTarget)) continue;
				// A link counts as what it points to. A link whose target is missing is neither a file
				// nor a folder.
				const kind = entry.isSymbolicLink() ? await stat(path).catch(() => null) : entry;
				if (kind?.isFile()) {
					if (isDocumentFileSelector(entry.name)) files.push(relativePath);
				} else if (kind?.isDirectory()) {
					const leadsInside =
						entry.isSymbolicLink() && realDirectory !== null && isWithinDirectory(realDirectory, linkTarget ?? path);
					if (!leadsInside) foldersToRead.push(relativePath);
				}
			}
		}
		return { files, folders: [...foldersRead] };
	}

	/**
	 * Where the files of one content record kind are stored and how a file is read back. This is the
	 * one place that knows the folders of documents and decisions; a new kind is one more case here.
	 * - `folder` and `archiveFolder`: where the record is, depending on `archived`.
	 * - `relativePath`: the record's path under that folder. A document keeps its subfolders; a
	 *   decision is stored flat, so its path is one file name.
	 * - `storedId` and `idsEqual`: the ID a file of this kind claims, to check a file before removal.
	 */
	private contentRecordStorage(kind: ContentRecordKind) {
		switch (kind) {
			case "document":
				return {
					folder: this.docsDir,
					archiveFolder: this.archiveDocsDir,
					relativePath: (record: ContentRecord) => normalizeDocumentRelativePath(record.path ?? `${record.id}.md`),
					storedId: (content: string) => parseDocument(content).id,
					idsEqual: documentIdsEqual,
				};
			case "decision":
				return {
					folder: this.decisionsDir,
					archiveFolder: this.archiveDecisionsDir,
					relativePath: (decision: ContentRecord) =>
						requireRecordFilename(decision.path ?? `${decision.id}.md`, "Decision"),
					storedId: (content: string) => parseDecision(content).id,
					idsEqual: decisionIdsEqual,
				};
		}
	}

	/**
	 * The file of a listed document or decision: in the folder of its kind, or in the archive folder
	 * of its kind when it is archived. This is the one place that maps `archived` to a folder.
	 */
	contentRecordFilePath(kind: ContentRecordKind, record: ContentRecord): string {
		if (kind === "document" && "kind" in record && record.kind === "file") {
			if (!record.path || !isDocumentFileSelector(record.path)) throw new Error("Invalid document file path.");
			const target = resolve(this.docsDir, ...record.path.split("/"));
			if (!isWithin(this.docsDir, target)) throw new Error("Invalid document file path.");
			return target;
		}
		const storage = this.contentRecordStorage(kind);
		const folder = record.archived ? storage.archiveFolder : storage.folder;
		return join(folder, ...storage.relativePath(record).split("/"));
	}

	/**
	 * The file of a listed document or decision as a path from the project root with forward slashes,
	 * for example `devkit/docs/guides/doc-3 - API-Guidelines.md`. Messages name a record's file this
	 * way, and a task's `documentation` entry that names the file is written this way.
	 */
	contentRecordProjectPath(kind: ContentRecordKind, record: ContentRecord): string {
		return relative(this.projectRoot, this.contentRecordFilePath(kind, record)).split(sep).join("/");
	}

	/**
	 * Removes the file of an archived document or decision for `Core.deleteContentRecord`, and returns
	 * its path. A file that is a symbolic link is removed as a link; the file it points to stays.
	 *
	 * Nothing but that file can be removed through this. It refuses, and removes nothing, when the
	 * record is not archived and when the file at its path does not claim the record's ID, for
	 * example because another file took its place after the record was listed. A path that leaves the
	 * archive folder (`..`, an absolute path, or a decision path with a folder in it) is refused by
	 * `contentRecordFilePath` already.
	 */
	async removeArchivedContentRecordFile(kind: ContentRecordKind, record: ContentRecord): Promise<string> {
		const refuse = (reason: string) => new Error(`The file of ${kind} ${record.id} was not removed: ${reason}`);
		if (!record.archived) throw refuse(`the ${kind} is not archived.`);
		const storage = this.contentRecordStorage(kind);
		const filePath = this.contentRecordFilePath(kind, record);
		const projectPath = this.contentRecordProjectPath(kind, record);
		let storedId: string;
		try {
			storedId = storage.storedId(await Bun.file(filePath).text());
		} catch {
			throw refuse(`${projectPath} cannot be read as a ${kind}.`);
		}
		if (!storage.idsEqual(storedId, record.id)) {
			throw refuse(`${projectPath} is the file of ${storedId}.`);
		}
		await unlink(filePath);
		return filePath;
	}

	/**
	 * Loads a document from the docs folder by ID. The content store uses it to read back a document
	 * that was just saved. It does not look at the archive: to resolve an ID a user gave, call
	 * `Core.getDocument`, which fails closed when an archived file claims the same ID.
	 */
	async loadDocument(id: string): Promise<Document> {
		const document = findDocumentBySelector(await this.listDocuments(), id, (candidate) =>
			this.contentRecordProjectPath("document", candidate),
		);
		if (!document) {
			throw new Error(documentNotFoundMessage(id));
		}
		return document;
	}

	private buildMilestoneIdentifierKeys(identifier: string): Set<string> {
		const normalized = identifier.trim().toLowerCase();
		const keys = new Set<string>();
		if (!normalized) {
			return keys;
		}

		keys.add(normalized);

		if (/^\d+$/.test(normalized)) {
			const numeric = String(Number.parseInt(normalized, 10));
			keys.add(numeric);
			keys.add(`m-${numeric}`);
			return keys;
		}

		const milestoneIdMatch = normalized.match(/^m-(\d+)$/);
		if (milestoneIdMatch?.[1]) {
			const numeric = String(Number.parseInt(milestoneIdMatch[1], 10));
			keys.add(numeric);
			keys.add(`m-${numeric}`);
		}

		return keys;
	}

	private buildMilestoneFilename(id: string, title: string): string {
		const safeTitle = title
			.replace(/[<>:"/\\|?*]/g, "")
			.replace(/\s+/g, "-")
			.toLowerCase()
			.slice(0, 50);
		return requireRecordFilename(`${id} - ${safeTitle}.md`, "Milestone");
	}

	private serializeMilestoneContent(milestone: Omit<Milestone, "description">): string {
		const { id, title, creationKey, dueDate, projectMilestones = [], rawContent } = milestone;
		const keyLine = creationKey ? `creation_key: ${JSON.stringify(creationKey)}\n` : "";
		const extra = Object.entries(planMetadata(milestone))
			.filter(([, v]) => v !== undefined)
			.map(([key, v]) => `${key}: ${JSON.stringify(v)}\n`)
			.join("");
		const links = projectMilestones.map((reference) => `  - ${reference}\n`).join("");
		return `---
id: ${id}
title: "${title.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"
${keyLine}${extra}${dueDate ? `due_date: "${dueDate}"\n` : ""}${links ? `project_milestones:\n${links}` : ""}---

${rawContent.trim()}
`;
	}

	private rewriteDefaultMilestoneDescription(rawContent: string, previousTitle: string, nextTitle: string): string {
		const defaultDescription = `Milestone: ${previousTitle}`;
		const descriptionSectionPattern = /(##\s+Description\s*(?:\r?\n)+)([\s\S]*?)(?=(?:\r?\n)##\s+|$)/i;

		return rawContent.replace(descriptionSectionPattern, (fullSection, heading: string, body: string) => {
			if (body.trim() !== defaultDescription) {
				return fullSection;
			}
			const trailingWhitespace = body.match(/\s*$/)?.[0] ?? "";
			return `${heading}Milestone: ${nextTitle}${trailingWhitespace}`;
		});
	}

	private async findMilestoneFile(
		identifier: string,
		scope: "active" | "archived" = "active",
	): Promise<{
		file: string;
		filepath: string;
		content: string;
		milestone: Milestone;
	} | null> {
		const normalizedInput = identifier.trim().toLowerCase();
		const candidateKeys = this.buildMilestoneIdentifierKeys(identifier);
		if (candidateKeys.size === 0) {
			return null;
		}
		const variantKeys = new Set<string>(candidateKeys);
		variantKeys.delete(normalizedInput);
		const canonicalInputId =
			/^\d+$/.test(normalizedInput) || /^m-\d+$/.test(normalizedInput)
				? `m-${String(Number.parseInt(normalizedInput.replace(/^m-/, ""), 10))}`
				: null;

		const milestonesDir = scope === "archived" ? this.archiveMilestonesDir : this.milestonesDir;
		const milestoneFiles = await Array.fromAsync(
			new Bun.Glob("m-*.md").scan({ cwd: milestonesDir, followSymlinks: true }),
		);

		const rawExactIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const canonicalRawIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const exactAliasIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const exactTitleMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const variantIdMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];
		const variantTitleMatches: Array<{ file: string; filepath: string; content: string; milestone: Milestone }> = [];

		for (const file of milestoneFiles) {
			if (file.toLowerCase() === "readme.md") {
				continue;
			}
			const filepath = join(milestonesDir, file);
			const content = await Bun.file(filepath).text();
			let milestone: Milestone;
			try {
				milestone = parseMilestone(content);
			} catch {
				continue;
			}
			const idKey = milestone.id.trim().toLowerCase();
			const idKeys = this.buildMilestoneIdentifierKeys(milestone.id);
			const titleKey = milestone.title.trim().toLowerCase();

			if (idKey === normalizedInput) {
				rawExactIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (canonicalInputId && idKey === canonicalInputId) {
				canonicalRawIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (idKeys.has(normalizedInput)) {
				exactAliasIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (titleKey === normalizedInput) {
				exactTitleMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (Array.from(idKeys).some((key) => variantKeys.has(key))) {
				variantIdMatches.push({ file, filepath, content, milestone });
				continue;
			}
			if (variantKeys.has(titleKey)) {
				variantTitleMatches.push({ file, filepath, content, milestone });
			}
		}

		const preferIdMatches = /^\d+$/.test(normalizedInput) || /^m-\d+$/.test(normalizedInput);
		const exactTitleMatch = exactTitleMatches.length === 1 ? exactTitleMatches[0] : null;
		const variantTitleMatch = variantTitleMatches.length === 1 ? variantTitleMatches[0] : null;
		const exactAliasIdMatch = exactAliasIdMatches.length === 1 ? exactAliasIdMatches[0] : null;
		const variantIdMatch = variantIdMatches.length === 1 ? variantIdMatches[0] : null;
		if (preferIdMatches) {
			return (
				rawExactIdMatches[0] ??
				canonicalRawIdMatches[0] ??
				exactAliasIdMatch ??
				variantIdMatch ??
				exactTitleMatch ??
				variantTitleMatch ??
				null
			);
		}
		return (
			rawExactIdMatches[0] ?? exactTitleMatch ?? canonicalRawIdMatches[0] ?? variantIdMatch ?? variantTitleMatch ?? null
		);
	}

	// Milestone operations
	private async listMilestonesInDirectory(milestonesDir: string, strict: boolean): Promise<Milestone[]> {
		const milestoneFiles = strict
			? (await physicalEntries(milestonesDir)).filter((name) => /^m-.*\.md$/i.test(name))
			: await Array.fromAsync(new Bun.Glob("m-*.md").scan({ cwd: milestonesDir, followSymlinks: true }));
		const milestones: Milestone[] = [];
		for (const file of milestoneFiles) {
			if (file.toLowerCase() === "readme.md") continue;
			try {
				const path = join(milestonesDir, file);
				if (strict) requirePhysicalFile(path);
				const content = strict ? decodeUtf8(await readFile(path)).replace(/^\uFEFF/, "") : await Bun.file(path).text();
				const row = parseMilestone(content);
				if (strict && (!row.id || !row.title)) throw new Error(`Incomplete milestone: ${file}`);
				milestones.push(row);
			} catch (error) {
				if (strict) throw error;
				// Match task loading: one malformed file must not hide every valid item.
			}
		}
		return milestones.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
	}

	async listMilestones(strict = false): Promise<Milestone[]> {
		try {
			return await this.listMilestonesInDirectory(this.milestonesDir, strict);
		} catch (error) {
			if (strict) throw error;
			return [];
		}
	}

	async listArchivedMilestones(strict = false): Promise<Milestone[]> {
		try {
			return await this.listMilestonesInDirectory(this.archiveMilestonesDir, strict);
		} catch (error) {
			if (strict) throw error;
			return [];
		}
	}

	async getMilestoneFilePath(identifier: string): Promise<string | null> {
		const match = await this.findMilestoneFile(identifier, "active");
		return match?.filepath ?? null;
	}

	async loadMilestone(id: string): Promise<Milestone | null> {
		try {
			const milestoneMatch = await this.findMilestoneFile(id, "active");
			return milestoneMatch?.milestone ?? null;
		} catch (_error) {
			return null;
		}
	}

	/** Writes the file of a new milestone. Use `Core.createMilestone`, which picks a free ID under the create lock. */
	async createMilestoneFile(
		id: string,
		title: string,
		description?: string,
		dueDate?: string,
		projectMilestones?: string[],
		planning?: Pick<Milestone, "roadmap" | "outcome" | "releaseGoal">,
		signal?: AbortSignal,
	): Promise<Milestone> {
		const content = this.serializeMilestoneContent({
			id,
			creationKey: randomUUID(),
			...planning,
			title,
			dueDate: normalizeDueDate(dueDate, "Due date"),
			projectMilestones,
			rawContent: `## Description

${description || `Milestone: ${title}`}`,
		});
		const milestonesDir = this.milestonesDir;
		await mkdir(milestonesDir, { recursive: true });
		if (signal || planning?.roadmap) directory(milestonesDir);
		await writeRecordFile(this, join(milestonesDir, this.buildMilestoneFilename(id, title)), content, undefined, () =>
			signal?.throwIfAborted(),
		);

		return parseMilestone(content);
	}

	async renameMilestone(
		identifier: string,
		title: string,
		dueDate?: string | null,
	): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
		previousTitle?: string;
		previousDueDate?: string;
	}> {
		const normalizedTitle = title.trim();
		if (!normalizedTitle) {
			return { success: false };
		}

		const normalizedDueDate = dueDate === null ? undefined : normalizeDueDate(dueDate, "Due date");
		try {
			const milestoneMatch = await this.findMilestoneFile(identifier, "active");
			if (!milestoneMatch) {
				return { success: false };
			}

			const { milestone } = milestoneMatch;
			const milestonesDir = this.milestonesDir;
			const targetFilename = this.buildMilestoneFilename(milestone.id, normalizedTitle);
			const targetPath = join(milestonesDir, targetFilename);
			const sourcePath = milestoneMatch.filepath;
			const nextRawContent = this.rewriteDefaultMilestoneDescription(
				milestone.rawContent,
				milestone.title,
				normalizedTitle,
			);
			const updatedContent = this.serializeMilestoneContent({
				...milestone,
				title: normalizedTitle,
				dueDate: dueDate === undefined ? milestone.dueDate : normalizedDueDate,
				rawContent: nextRawContent,
			});

			const updated = parseMilestone(updatedContent);
			await writeRecordFile(
				this,
				targetPath,
				updatedContent,
				recordSource(sourcePath, milestoneMatch.content, "Milestone", milestone.id),
			);

			return {
				success: true,
				sourcePath,
				targetPath,
				milestone: updated,
				previousTitle: milestone.title,
				previousDueDate: milestone.dueDate,
			};
		} catch {
			return { success: false };
		}
	}

	/**
	 * Changes the project milestones an active milestone is linked to and returns the path of its file. The links are
	 * read under the lock, so two commands that link different projects at the same time both keep their link.
	 */
	async updateMilestoneLinks(id: string, change: (references: string[]) => string[]): Promise<string> {
		return await this.withCreateLock(async () => {
			const match = await this.findMilestoneFile(id, "active");
			if (!match) throw new Error(`Milestone not found: ${id}`);
			const { milestone, filepath } = match;
			const projectMilestones = change(milestone.projectMilestones ?? []);
			await writeRecordFile(
				this,
				filepath,
				this.serializeMilestoneContent({ ...milestone, projectMilestones }),
				recordSource(filepath, match.content, "Milestone", milestone.id),
			);
			return filepath;
		});
	}

	async loadArchivedMilestone(id: string): Promise<Milestone | null> {
		try {
			const milestoneMatch = await this.findMilestoneFile(id, "archived");
			return milestoneMatch?.milestone ?? null;
		} catch (_error) {
			return null;
		}
	}

	async archiveMilestone(identifier: string): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
	}> {
		return this.moveMilestoneFile(identifier, "active");
	}

	async restoreMilestone(identifier: string): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
		conflict?: Milestone;
		targetExists?: boolean;
	}> {
		return this.moveMilestoneFile(identifier, "archived");
	}

	private async moveMilestoneFile(
		identifier: string,
		source: "active" | "archived",
	): Promise<{
		success: boolean;
		sourcePath?: string;
		targetPath?: string;
		milestone?: Milestone;
		conflict?: Milestone;
		targetExists?: boolean;
	}> {
		const normalized = identifier.trim();
		if (!normalized) {
			return { success: false };
		}

		try {
			const milestoneMatch = await this.findMilestoneFile(normalized, source);
			if (!milestoneMatch) {
				return { success: false };
			}

			if (source === "archived") {
				const activeMilestones = await this.listMilestones();
				const conflict = findMilestoneRestoreConflict(milestoneMatch.milestone, activeMilestones);
				if (conflict) {
					return {
						success: false,
						milestone: milestoneMatch.milestone,
						conflict,
					};
				}
			}
			const milestonesDir = source === "archived" ? this.milestonesDir : this.archiveMilestonesDir;
			const targetPath = join(milestonesDir, milestoneMatch.file);
			if (source === "archived" && (await Bun.file(targetPath).exists())) {
				return {
					success: false,
					milestone: milestoneMatch.milestone,
					targetExists: true,
				};
			}

			await ensureDirectoryExists(dirname(targetPath));
			await rename(milestoneMatch.filepath, targetPath);

			return {
				success: true,
				sourcePath: milestoneMatch.filepath,
				targetPath,
				milestone: milestoneMatch.milestone,
			};
		} catch (_error) {
			return { success: false };
		}
	}

	/** The milestone the file at `filePath` holds, or null when the file is gone or no longer parses. */
	async readMilestoneFile(filePath: string): Promise<Milestone | null> {
		let content: string;
		try {
			content = await readFile(filePath, "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
		try {
			return parseMilestone(content);
		} catch {
			// The lookups skip a file that does not parse, so it names no milestone here either.
			return null;
		}
	}

	/** The archived milestone file an ID, numeric alias or title names, or null when none does. */
	async findArchivedMilestone(identifier: string): Promise<{ filePath: string; milestone: Milestone } | null> {
		try {
			const match = await this.findMilestoneFile(identifier, "archived");
			return match && { filePath: match.filepath, milestone: match.milestone };
		} catch (error) {
			// A project that never archived a milestone has no archive folder.
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}
	}

	// Config operations
	/** Uncached reads see the file on disk and leave the config published by the running Core untouched. */
	async loadConfig({ useCache = true }: { useCache?: boolean } = {}): Promise<DevKitConfig | null> {
		// A workspace has a manifest, never a project config. Its records share the normal file operations.
		if (this.workspaceRecords) return this.workspaceRecords.config;
		if (useCache && this.cachedConfig !== null) {
			return this.cachedConfig;
		}

		const configPath = this.location.configPath;
		let content: string;
		try {
			content = decodeUtf8(await readFile(configPath));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw error;
		}

		// A value DevKit cannot read is reported, not swallowed: callers must not silently
		// fall back to defaults while the config file says something else.
		const config = this.parseConfig(content);
		this.enforceStorageMode(config);
		if (this.pinnedDevKitDirectory !== undefined && this.location.configSource === "root") {
			const resolution = resolveDevKitDirectoryFromRootConfig(this.projectRoot, config.devkitDirectory);
			this.assertDevKitDirectoryBinding(resolution.devkitPath ?? join(this.projectRoot, DEFAULT_DIRECTORIES.DEVKIT));
		}
		if (useCache) {
			this.cachedConfig = config;
			this.cachedConfigSnapshot = { path: configPath, content };
		}
		return config;
	}

	private enforceStorageMode(config: DevKitConfig) {
		if (!this.external) return;
		const external = externalWorkspace(this.projectRoot);
		if (!external && !scopeWorkspace(this.projectRoot) && !sourceBinding(this.projectRoot))
			throw new Error("External storage binding has changed.");
		const data = external ? registry(this.projectRoot) : undefined;
		const allowed = new Set(
			data ? repositoryIds(this.projectRoot, data).map((id) => ownerRelative(this.projectRoot, id, data)) : [],
		);
		if (config.projects?.some((path) => !allowed.has(path)))
			throw new Error("Invalid external workspace registration.");
		Object.assign(config, {
			filesystemOnly: true,
			autoCommit: false,
			remoteOperations: false,
			checkActiveBranches: false,
		});
	}

	async saveConfig(config: DevKitConfigInput): Promise<void> {
		const expected = this.cachedConfigSnapshot?.content;
		return this.withOwners([this.owner], () => this.saveCurrentConfig(config, expected));
	}
	private async saveCurrentConfig(config: DevKitConfigInput, expected: string | undefined): Promise<void> {
		const normalizedConfig: DevKitConfig = {
			...config,
			dataVersion: config.dataVersion ?? DEVKIT_DATA_VERSION,
			...(this.location.configSource === "root" ? { devkitDirectory: this.location.directory } : {}),
			definitionOfDone: this.normalizeDefinitionOfDone(config.definitionOfDone),
		};
		if (this.location.configSource === "folder") {
			delete normalizedConfig.devkitDirectory;
		}
		const configPath = this.location.configPath;
		if (normalizedConfig.browserHostname !== undefined) {
			normalizedConfig.browserHostname = normalizeBrowserHostname(normalizedConfig.browserHostname);
		}
		let original: string | undefined;
		try {
			original = decodeUtf8(await readFile(configPath));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		}
		if (this.external && expected !== undefined && expected !== original)
			throw new Error("Project configuration changed. Read again.");
		if (original !== undefined) {
			try {
				this.parseConfig(original);
			} catch (error) {
				throw new Error(`Cannot save config ${configPath}: ${(error as Error).message}`, { cause: error });
			}
		}
		this.enforceStorageMode(normalizedConfig);
		const content = serializeConfig(normalizedConfig, original, configPath);
		this.parseConfig(content);
		this.assertDevKitDirectoryBinding();
		if (original === undefined) {
			await mkdir(dirname(configPath), { recursive: true });
			await atomicFile(configPath, content, "create");
		} else {
			await this.writeRecordIfUnchanged(configPath, original, content, "Project configuration");
		}
		this.cachedConfig = normalizedConfig;
		this.cachedConfigSnapshot = { path: configPath, content };
	}

	// Utility methods
	sanitizeFilename(filename: string): string {
		// Remove path-unsafe characters, then strip noisy punctuation before normalizing whitespace
		const sanitized = filename
			.replace(/[<>:"/\\|?*]/g, "-")
			// biome-ignore lint/complexity/noUselessEscapeInRegex: we need explicit escapes inside the character class
			.replace(/['(),!@#$%^&+=\[\]{};]/g, "")
			.replace(/\s+/g, "-")
			.replace(/-+/g, "-")
			.replace(/^-|-$/g, "");
		// A punctuation-only title sanitizes to nothing; fall back so filenames keep the "<id> - <title>.md" shape
		return sanitized || "untitled";
	}

	parseConfig(source: string): DevKitConfig {
		return parseConfig(this.projectRoot, this.location.configPath, source);
	}
	private normalizeDefinitionOfDone(definitionOfDone: unknown): string[] | undefined {
		if (!Array.isArray(definitionOfDone)) {
			return undefined;
		}

		return trimmedValues(definitionOfDone.filter((item): item is string => typeof item === "string"));
	}
}
