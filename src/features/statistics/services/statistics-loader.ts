import { Core } from "../../../app/devkit.ts";
import type { TaskCorpusSnapshot } from "../../../infrastructure/cache/content-store.ts";
import { withRepositoryReads } from "../../../infrastructure/git/record-reader.ts";
import { taskWithDetails } from "../../../infrastructure/markdown/task-body.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { readWorkspaceProjects, resolveSuperprojectRoot } from "../../../infrastructure/storage/workspace.ts";
import { DEFAULT_STATUSES } from "../../../shared/constants/index.ts";
import { milestoneLinkKey } from "../../milestones/domain/milestone-lifecycle.ts";
import { countedMilestones, readMilestoneLinks } from "../../milestones/domain/milestone-links.ts";
import type { DevKitConfig } from "../../settings/types/settings.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import { subtreeProjectsOfScope } from "../../workspaces/domain/subproject-tree.ts";
import { requireWorkspaceProject } from "../../workspaces/services/workspace.ts";
import {
	computeProjectStatistics,
	computeWorkspaceStatistics,
	type MilestoneTaskSource,
	type ProjectStatisticsInput,
	type StatisticsSnapshot,
	type WorkspaceNodeInput,
	type WorkspaceStatisticsInput,
} from "../domain/statistics.ts";

export interface LoadProjectStatisticsOptions {
	projectId?: string;
	projectName?: string;
	treePath?: string;
	windowDays?: number | null;
	includeCrossBranch?: boolean;
	corpus?: TaskCorpusSnapshot;
	currentConfig?: DevKitConfig | null;
	referenceDate?: Date;
	progressCallback?: (message: string) => void;
}

export async function readProjectStatisticsInput(
	core: Core,
	options: LoadProjectStatisticsOptions = {},
): Promise<ProjectStatisticsInput> {
	// Tasks and the document library must see the same branch tips in a standalone report too.
	return withRepositoryReads(() => readProjectRecords(core, options));
}

async function readProjectRecords(core: Core, options: LoadProjectStatisticsOptions): Promise<ProjectStatisticsInput> {
	const fs = core.filesystem;
	let tasks: Task[];
	let drafts: Task[];
	let statuses: string[];
	let priorities: string[];
	let ambiguousIds: ReadonlySet<string> | undefined;
	const currentConfig =
		options.currentConfig !== undefined
			? options.currentConfig
			: await fs.loadConfig(options.corpus ? undefined : { useCache: false });
	const effectiveConfig = options.corpus?.config ?? currentConfig;

	if (options.corpus) {
		tasks = options.corpus.identityIndex?.getTasks(true) ?? options.corpus.activeTasks;
		ambiguousIds = options.corpus.identityIndex?.getContestedIds();
		drafts = await fs.listDrafts();
		statuses = (effectiveConfig?.statuses || DEFAULT_STATUSES) as string[];
		priorities = currentConfig?.priorities ?? effectiveConfig?.priorities ?? [];
	} else if (options.includeCrossBranch ?? true) {
		const loaded = await core.loadAllTasksForStatistics(options.progressCallback);
		tasks = loaded.tasks;
		ambiguousIds = loaded.ambiguousIds;
		drafts = loaded.drafts;
		statuses = loaded.statuses;
		priorities = currentConfig?.priorities ?? loaded.priorities;
	} else {
		const index = await core.loadWorkingCopyTaskIndex();
		tasks = index.getTasks(true);
		ambiguousIds = index.getContestedIds();
		drafts = await fs.listDrafts();
		statuses = currentConfig?.statuses ?? [...DEFAULT_STATUSES];
		priorities = currentConfig?.priorities ?? [];
	}

	const [milestones, archivedMilestones, library] = await Promise.all([
		fs.listMilestones(),
		fs.listArchivedMilestones(),
		core.readLibrary(),
	]);

	return {
		projectId: options.projectId,
		projectName: options.projectName ?? effectiveConfig?.projectName ?? currentConfig?.projectName ?? "Project",
		projectPath: fs.rootDir,
		treePath: options.treePath,
		tasks: tasks.map(taskWithDetails),
		drafts,
		statuses,
		priorities,
		types: currentConfig?.types ?? effectiveConfig?.types,
		decisionStatuses: currentConfig?.decisionStatuses ?? effectiveConfig?.decisionStatuses,
		ambiguousIds,
		milestones,
		archivedMilestones,
		documents: library.documents,
		decisions: library.decisions,
		windowDays: options.windowDays,
		referenceDate: options.referenceDate,
	};
}

export async function loadSingleProjectStatistics(
	core: Core,
	options: LoadProjectStatisticsOptions = {},
): Promise<StatisticsSnapshot> {
	const input = await readProjectStatisticsInput(core, options);
	return computeProjectStatistics(input);
}

export interface LoadWorkspaceStatisticsOptions {
	scopeSelector?: string;
	windowDays?: number | null;
	referenceDate?: Date;
	progressCallback?: (message: string) => void;
}

export type LoadedStatisticsInput =
	{ kind: "project"; input: ProjectStatisticsInput } | { kind: "workspace"; input: WorkspaceStatisticsInput };

export async function readWorkspaceStatisticsInput(
	rootOrConfigPath: string,
	options: LoadWorkspaceStatisticsOptions = {},
): Promise<LoadedStatisticsInput> {
	return withRepositoryReads(() => readStatisticsTree(rootOrConfigPath, options));
}

async function readStatisticsTree(
	rootOrConfigPath: string,
	options: LoadWorkspaceStatisticsOptions,
): Promise<LoadedStatisticsInput> {
	const workspaceRoot = resolveSuperprojectRoot(rootOrConfigPath);
	const rootCore = new Core(workspaceRoot);
	const rootConfig = await rootCore.filesystem.loadConfig({ useCache: false });
	const rootName = rootConfig?.projectName || "Workspace";

	if (options.scopeSelector === ".") {
		return {
			kind: "project",
			input: await readProjectStatisticsInput(rootCore, {
				projectId: ".",
				projectName: rootName,
				treePath: ".",
				windowDays: options.windowDays,
				referenceDate: options.referenceDate,
				progressCallback: options.progressCallback,
			}),
		};
	}

	const entries = await readWorkspaceProjects(workspaceRoot);
	let targetScopeId: string | undefined;
	let scopeName = rootName;
	let scopePath = workspaceRoot;

	if (options.scopeSelector) {
		const target = requireWorkspaceProject(entries, options.scopeSelector, workspaceRoot);
		if (!target.isSuperproject || (target.children?.length ?? 0) === 0) {
			const leafCore = new Core(target.path);
			const leafConfig = await leafCore.filesystem.loadConfig({ useCache: false });
			return {
				kind: "project",
				input: await readProjectStatisticsInput(leafCore, {
					projectId: target.id,
					projectName: target.name ?? leafConfig?.projectName ?? target.id,
					treePath: target.treePath ?? target.id,
					windowDays: options.windowDays,
					referenceDate: options.referenceDate,
					progressCallback: options.progressCallback,
				}),
			};
		}
		targetScopeId = target.id;
		scopeName = target.name ?? target.id;
		scopePath = target.path;
	}

	const neededIds = new Set(subtreeProjectsOfScope(entries, targetScopeId).map((e) => e.id));
	const nodes: WorkspaceNodeInput[] = [];

	for (const entry of entries) {
		if (!neededIds.has(entry.id) || entry.error || !resolveDevKitDirectory(entry.path).configPath) {
			nodes.push({ ...entry });
			continue;
		}
		try {
			options.progressCallback?.(`Reading ${entry.name ?? entry.id}...`);
			const projectInput = await readProjectStatisticsInput(new Core(entry.path), {
				projectId: entry.id,
				projectName: entry.name,
				treePath: entry.treePath ?? entry.id,
				windowDays: options.windowDays,
				referenceDate: options.referenceDate,
			});
			nodes.push({
				...entry,
				name: entry.name ?? projectInput.projectName,
				projectInput,
			});
		} catch (error) {
			nodes.push({
				...entry,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}

	let rootInput: ProjectStatisticsInput | undefined;
	if (!targetScopeId && resolveDevKitDirectory(workspaceRoot).configPath) {
		try {
			rootInput = await readProjectStatisticsInput(rootCore, {
				projectId: ".",
				projectName: rootName,
				treePath: ".",
				windowDays: options.windowDays,
				referenceDate: options.referenceDate,
			});
		} catch {
			// Workspace root may only hold config.yml with projects: and no local record folders.
		}
	}

	const projectInputs = [rootInput, ...nodes.map((node) => node.projectInput)];
	const milestoneTaskSources = await readMilestoneTaskSources(projectInputs.filter((project) => project !== undefined));

	return {
		kind: "workspace",
		input: {
			scopeId: targetScopeId,
			scopeName,
			scopePath,
			rootInput,
			nodes,
			milestoneTaskSources,
			windowDays: options.windowDays,
			referenceDate: options.referenceDate,
		},
	};
}

/**
 * Follows the links of all milestones for {@link WorkspaceStatisticsInput.milestoneTaskSources}. Most linked projects
 * are in `projects` already, so their tasks are not read again.
 */
async function readMilestoneTaskSources(
	projects: readonly ProjectStatisticsInput[],
): Promise<Map<string, MilestoneTaskSource[]>> {
	const inputs = new Map(projects.map((project) => [project.projectPath, Promise.resolve(project)]));
	const readProject = (root: string) => {
		const input = inputs.get(root) ?? readProjectStatisticsInput(new Core(root));
		inputs.set(root, input);
		return input;
	};
	const sourcesByMilestone = new Map<string, MilestoneTaskSource[]>();
	for (const { projectPath = "", milestones = [] } of projects) {
		for (const milestone of milestones) {
			const links = await readMilestoneLinks(projectPath, milestone, { checkProject: readProject });
			if (links.length === 0) continue;
			const sources: MilestoneTaskSource[] = [];
			for (const counted of countedMilestones(projectPath, milestone, links)) {
				sources.push({ project: await readProject(counted.root), milestone: counted.milestone });
			}
			sourcesByMilestone.set(milestoneLinkKey(projectPath, milestone.id), sources);
		}
	}
	return sourcesByMilestone;
}

export function computeStatisticsFromLoadedInput(
	loaded: LoadedStatisticsInput,
	windowDays?: number | null,
): StatisticsSnapshot {
	const resolvedWindow = windowDays === undefined ? loaded.input.windowDays : windowDays;
	if (loaded.kind === "project") {
		return computeProjectStatistics({ ...loaded.input, windowDays: resolvedWindow });
	}
	return computeWorkspaceStatistics({ ...loaded.input, windowDays: resolvedWindow });
}

export async function loadWorkspaceStatistics(
	rootOrConfigPath: string,
	options: LoadWorkspaceStatisticsOptions = {},
): Promise<StatisticsSnapshot> {
	const loaded = await readWorkspaceStatisticsInput(rootOrConfigPath, options);
	return computeStatisticsFromLoadedInput(loaded, options.windowDays);
}

/**
 * Returns an async window reloader that reads disk/git at most once and recomputes
 * subsequent window switches (`14d` / `30d` / `90d` / `All`) purely in memory.
 */
export function createCachedStatisticsWindowLoader(
	loadInput: () => Promise<LoadedStatisticsInput>,
	initialInput?: LoadedStatisticsInput,
): (windowDays: number | null) => Promise<StatisticsSnapshot> {
	let cachedPromise: Promise<LoadedStatisticsInput> | null = initialInput ? Promise.resolve(initialInput) : null;
	return async (windowDays: number | null) => {
		if (!cachedPromise) {
			cachedPromise = loadInput().catch((err) => {
				cachedPromise = null;
				throw err;
			});
		}
		const loaded = await cachedPromise;
		return computeStatisticsFromLoadedInput(loaded, windowDays);
	};
}
