import { basename, relative, resolve } from "node:path";
import { externalWorkspace, registry, repositoryIds, scopeWorkspace } from "../../../../shared/external-storage.ts";
import { Core } from "../../../app/devkit.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import {
	normalizeSubprojectSelector,
	readWorkspaceProjects,
	resolveSuperprojectRoot,
	type WorkspaceProject,
} from "../../../infrastructure/storage/workspace.ts";
import { DEFAULT_STATUSES } from "../../../shared/constants/index.ts";
import { overviewTaskCounts } from "../../../shared/terminal-status.ts";
import { EntityType } from "../../../shared/types/index.ts";
import type { Decision } from "../../decisions/types/decisions.ts";
import { getPrefixForType } from "../../settings/domain/prefix-config.ts";
import type { DevKitConfig } from "../../settings/types/settings.ts";
import { type TaskListItem, taskCorpusFromSnapshot, withReadiness } from "../../tasks/domain/task-detail.ts";
import type { Task } from "../../tasks/types/tasks.ts";

export interface WorkspaceProjectCounts {
	projectName: string;
	openTasks: number;
	draftCount?: number;
}

export type WorkspaceOverviewTask = TaskListItem;

export interface WorkspaceProjectData {
	config: DevKitConfig;
	openTasks: number;
	/** Pairs retain the configured order, including for numeric column names. */
	statusCounts: Array<[string, number]>;
	tasks: WorkspaceOverviewTask[];
	branch: string | null;
	decisions: Decision[];
	drafts: Task[];
}

async function readProjectTasks(core: Core) {
	const snapshot = await core.readTaskSnapshot();
	const { config, identityIndex: index, tasks } = snapshot;
	if (!config || !index) throw new Error("No readable DevKit project configuration found.");
	const statuses = config.statuses ?? DEFAULT_STATUSES;
	const { statusCounts, openTasks } = overviewTaskCounts(tasks, statuses);
	return { config, snapshot, tasks, statusCounts, openTasks };
}

export async function readWorkspaceProjectCounts(
	core: Core,
	includeDraftCount: boolean,
): Promise<WorkspaceProjectCounts> {
	const { config, openTasks } = await readProjectTasks(core);
	const counts = { projectName: config.projectName, openTasks };
	if (!includeDraftCount) return counts;
	return { ...counts, draftCount: (await core.fs.listDrafts()).length };
}

export async function readProjectTaskList(core: Core) {
	const { config, snapshot, tasks, statusCounts, openTasks } = await readProjectTasks(core);
	const items = withReadiness(tasks, taskCorpusFromSnapshot(snapshot));
	return { config, tasks: items, statusCounts, openTasks };
}

export async function readWorkspaceProjectData(core: Core): Promise<WorkspaceProjectData> {
	const { config, tasks, statusCounts, openTasks } = await readProjectTaskList(core);
	const [branch, decisions, drafts] = await Promise.all([
		config.filesystemOnly ? null : core.git.getCurrentBranch(),
		core.listDecisions(),
		core.fs.listDrafts(),
	]);
	return {
		config,
		tasks,
		openTasks,
		statusCounts: [...statusCounts],
		branch: branch || null,
		decisions,
		drafts,
	};
}

/** Count the same active tasks the project list displays. */
export async function readWorkspaceProjectSummary(project: WorkspaceProject) {
	const { id, path, relativePath, treePath, parentId, domainName, ancestors, children, isSuperproject, hasOwnRecords } =
		project;
	const metadata = {
		...(project.kind ? { kind: project.kind } : {}),
		...(project.sourceRoot
			? { sourceRoot: project.sourceRoot, sourceUnavailable: Boolean(project.sourceUnavailable) }
			: {}),
		...(relativePath ? { relativePath } : {}),
		...(treePath ? { treePath } : {}),
		...(parentId ? { parentId } : {}),
		...(domainName ? { domainName } : {}),
		...(ancestors?.length ? { ancestors } : {}),
		...(children?.length ? { children } : {}),
		...(isSuperproject ? { isSuperproject } : {}),
		...(hasOwnRecords !== undefined ? { hasOwnRecords } : {}),
	};
	let name = project.name ?? id;
	if (project.error) return { id, name, path, ...metadata, error: project.error };

	try {
		const { config, statusCounts, openTasks } = await readProjectTasks(new Core(path));
		name = project.name ?? config.projectName ?? id;

		return {
			id,
			name,
			path,
			...metadata,
			openTasks,
			taskPrefix: getPrefixForType(EntityType.Task, config),
			statusCounts,
		};
	} catch (error) {
		return { id, name, path, ...metadata, error: error instanceof Error ? error.message : String(error) };
	}
}

/**
 * The mounted project that `--project <selector>` names. `--project .`, the workspace root's own
 * records, is handled by the command line before this runs, so an unknown value is pointed to `.` as
 * well as to the workspace list.
 */
export async function selectWorkspaceProject(rootOrConfigPath: string, selector: string): Promise<WorkspaceProject> {
	const rootDir = resolveSuperprojectRoot(rootOrConfigPath);
	const project = findWorkspaceProject(await readWorkspaceProjects(rootDir), selector, rootDir);
	if (!project) {
		throw new Error(
			`Unknown project "${selector}". Use --project . for the workspace root. Run devkit workspace list to see available projects.`,
		);
	}
	return requireReadableProject(project);
}

/**
 * The mounted project `selector` names. Its unknown-project message does not offer `--project .`:
 * decision and document moves cannot use the workspace root as a mounted project, and the statistics
 * scope comes from the browser's `?scope=` address, never from `--project`.
 */
export function requireWorkspaceProject(
	projects: readonly WorkspaceProject[],
	selector: string,
	superprojectRoot?: string,
): WorkspaceProject {
	const project = findWorkspaceProject(projects, selector, superprojectRoot);
	if (!project) {
		throw new Error(`Unknown project "${selector}". Run devkit workspace list to see available projects.`);
	}
	return requireReadableProject(project);
}

/** Matches a project key, tree path, relative path, folder or project name. Refuses a name several projects share. */
export function findWorkspaceProject(
	projects: readonly WorkspaceProject[],
	selector: string,
	superprojectRoot?: string,
): WorkspaceProject | undefined {
	const cleaned = normalizeSubprojectSelector(selector);
	const storage =
		superprojectRoot &&
		(scopeWorkspace(superprojectRoot) ?? (externalWorkspace(superprojectRoot) ? superprojectRoot : undefined));
	if (
		storage &&
		selector === cleaned &&
		(repositoryIds(storage).includes(cleaned.toLowerCase()) ||
			registry(storage).groups.some((g) => g.id === cleaned.toLowerCase()))
	)
		return projects.find((entry) => entry.id === cleaned);
	// A local tree path such as web must win over the basename of shop/web.
	const paths = projects.filter(
		(entry) =>
			entry.treePath === cleaned || (entry.relativePath && normalizeSubprojectSelector(entry.relativePath) === cleaned),
	);
	const exact = paths.length ? paths : projects.filter((entry) => entry.id === cleaned);
	if (exact.length > 1) throw new Error("Ambiguous project key or path.");
	let project = exact[0];
	if (!project && superprojectRoot) {
		const resolvedCandidate = resolve(superprojectRoot, selector);
		const matches = projects.filter(
			(entry) =>
				resolve(entry.path) === resolvedCandidate ||
				(entry.sourceRoot && !entry.sourceUnavailable && !relative(entry.sourceRoot, resolvedCandidate)),
		);
		if (matches.length > 1) throw new Error("Ambiguous project path. Use a project key.");
		project = matches[0];
	}
	if (!project && superprojectRoot) {
		// Retained and out-of-scope keys must not fall through to a different owner's display name.
		if (
			storage &&
			(!/^[^/\\]+$/.test(cleaned) ||
				repositoryIds(storage).includes(cleaned.toLowerCase()) ||
				registry(storage).groups.some((g) => g.id === cleaned.toLowerCase()))
		)
			return;
	}
	if (!project) {
		const byName = projects.filter(
			(entry) =>
				basename(entry.path).toLowerCase() === cleaned.toLowerCase() ||
				(entry.name && entry.name.trim().toLowerCase() === cleaned.toLowerCase()),
		);
		if (byName.length > 1) {
			throw new Error(
				`Project "${selector}" is ambiguous (${byName.map((item) => item.id).join(", ")}). Pass an explicit project key to --project.`,
			);
		}
		project = byName[0];
	}
	return project;
}

function requireReadableProject(project: WorkspaceProject): WorkspaceProject {
	if (project.error) throw new Error(`Project "${project.id}": ${project.error}`);
	if (!resolveDevKitDirectory(project.path).configPath) {
		throw new Error(`Project "${project.id}" has no DevKit project configuration at ${project.path}.`);
	}
	return project;
}
