import { feature } from "bun:bundle";
import { lstat, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { embeddedNotices } from "../../../../shared/distribution-notices.ts";
import { assertActiveLocksHeld, withFileLock } from "../../../../shared/file-lock.ts";
import {
	checkPublicationDirectory,
	manifestName,
	publicationManifest,
	validateMap,
} from "../../../../shared/publication.ts";
import { Core } from "../../../app/devkit.ts";
import browserBundle from "../../../app/web/index.html";
import { taskWithDetails } from "../../../infrastructure/markdown/task-body.ts";
import { mapWorkspaceProjects, resolveSubprojectTree } from "../../../infrastructure/storage/workspace.ts";
import { decisionIdKey } from "../../decisions/domain/decision-id.ts";
import type { Decision } from "../../decisions/types/decisions.ts";
import { documentStoreKey } from "../../documents/domain/document-id.ts";
import type { Document } from "../../documents/types/documents.ts";
import { createMilestoneFilterValueResolver } from "../../milestones/domain/milestone-filter.ts";
import { collectArchivedMilestoneKeys, milestoneKey } from "../../milestones/services/milestones.ts";
import type { Milestone } from "../../milestones/types/milestones.ts";
import { resolveTaskDocuments } from "../../records/domain/record-links.ts";
import type { DevKitConfig } from "../../settings/types/settings.ts";
import { buildDependencyGraph } from "../../tasks/domain/dependency-graph.ts";
import { resolveTaskDecisionLinks, taskCorpusFromSnapshot } from "../../tasks/domain/task-detail.ts";
import { canonicalTaskId } from "../../tasks/domain/task-id.ts";
import { resolveTaskCapabilities } from "../../tasks/domain/task-lifecycle.ts";
import { findLocalDuplicateTaskIds } from "../../tasks/services/duplicate-task-repair.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import { BROWSER_SNAPSHOT_ID, type BrowserSnapshot, type PublishedTaskLinks } from "../web/lib/browser-snapshot.ts";
import { copyBrowserAttachments } from "./browser-export-assets.ts";

export type BrowserExportSections = Partial<
	Record<"drafts" | "tasks" | "docs" | "decisions" | "milestones", boolean>
> & {
	architectureMap?: string;
	revision?: string;
	includeProject?: string[];
};

function publishedConfig(config: DevKitConfig, sections: BrowserExportSections): DevKitConfig {
	return {
		projectName: config.projectName,
		dataVersion: config.dataVersion,
		statuses: config.statuses,
		...(sections.decisions && { decisionStatuses: config.decisionStatuses }),
		labels: config.labels,
		types: config.types,
		priorities: config.priorities,
		dateFormat: config.dateFormat,
		defaultStatus: config.defaultStatus,
		definitionOfDone: config.definitionOfDone,
		hideEmptyColumns: config.hideEmptyColumns,
		maxColumnWidth: config.maxColumnWidth,
		zeroPaddedIds: config.zeroPaddedIds,
		prefixes: config.prefixes,
	};
}

/** Read each linked checkout or commit once. Keep only links to records the publisher selected. */
async function publishedTaskLinks(
	core: Core,
	tasks: Task[],
	statuses: string[],
	docs?: Document[],
	decisions?: Decision[],
): Promise<Record<string, PublishedTaskLinks> | undefined> {
	const active = new Set(tasks.map((task) => canonicalTaskId(task.id)));
	const dependedOn = new Set(tasks.flatMap((task) => task.dependencies.map((id) => canonicalTaskId(id))));
	const publishedDocs = new Set(docs?.map(documentStoreKey));
	const publishedDecisions = new Set(decisions?.map((decision) => decisionIdKey(decision.id)));
	const needsGraph = (task: Task) =>
		task.fieldSources?.content && (task.dependencies.length > 0 || dependedOn.has(canonicalTaskId(task.id)));
	const linked = tasks.filter(
		(task) =>
			needsGraph(task) ||
			(docs && task.documentation?.length) ||
			(decisions && (task.decisions?.length || task.questions?.some((q) => q.decisionId))),
	);
	if (!linked.length) return undefined;
	const links: Record<string, PublishedTaskLinks> = {};
	const groups = Map.groupBy(
		linked,
		(task) => task.fieldSources?.content?.worktree ?? task.fieldSources?.content?.commit,
	);
	for (const group of groups.values()) {
		const source = await core.readRelatedRecords(group[0]?.fieldSources?.content);
		const documents = source.documents.filter((doc) => !doc.archived && publishedDocs.has(documentStoreKey(doc)));
		const rules = source.decisions.filter(
			(decision) => !decision.archived && publishedDecisions.has(decisionIdKey(decision.id)),
		);
		const corpus = {
			tasks: source.tasks.filter(
				(task) => active.has(canonicalTaskId(task.id)) && task.status.toLowerCase() !== "draft",
			),
			archivedTasks: source.archivedTasks.map(({ id, status }) => ({ id, status })),
			statuses,
		};
		for (const task of group) {
			const capabilities = resolveTaskCapabilities(task, { readOnly: true });
			links[task.id] = {
				...resolveTaskDecisionLinks(task, capabilities, rules, []),
				...(docs && task.documentation?.length && { resolvedDocuments: resolveTaskDocuments(core, task, documents) }),
				...(needsGraph(task) && { dependencyGraph: buildDependencyGraph(task, corpus) }),
			};
		}
	}
	return links;
}

function publishedTask({
	filePath: _,
	fileRevision: _revision,
	fieldSources: _sources,
	onStatusChange: _hook,
	...task
}: Task) {
	return task;
}

async function loadPublishedTasks(core: Core, activeMilestones: Promise<Milestone[]>, pinned: boolean) {
	const fs = core.fs;
	const [snapshot, milestones, archivedMilestones] = await Promise.all([
		core.readTaskSnapshot({ includeCrossBranch: !pinned }),
		activeMilestones,
		fs.listArchivedMilestones(),
	]);
	if (
		pinned &&
		((await fs.findUnreadableTaskFiles(snapshot)).length || (await findLocalDuplicateTaskIds(core, snapshot)).length)
	) {
		throw new Error("Cannot publish unreadable or duplicate tasks");
	}
	const { tasks: records, archivedTasks } = taskCorpusFromSnapshot(snapshot);
	const archivedKeys = new Set(collectArchivedMilestoneKeys(archivedMilestones, milestones));
	const resolveMilestone = createMilestoneFilterValueResolver(milestones, archivedMilestones);
	const activeTasks = records.filter((task) => task.status.trim().toLowerCase() !== "draft").map(taskWithDetails);
	const tasks = activeTasks.map(publishedTask).map((task) => {
		const milestone = task.milestone ?? "";
		const resolvedMilestone = resolveMilestone.resolveId(milestone) ?? milestone;
		return archivedKeys.has(milestoneKey(resolvedMilestone)) ? { ...task, milestone: undefined } : task;
	});
	// Keep statuses for referenced archives so final-status tasks still satisfy dependencies.
	const dependencyIds = new Set(tasks.flatMap((task) => task.dependencies.map((id) => canonicalTaskId(id))));
	const archivedDependencyStatuses = archivedTasks
		.filter(({ id }) => dependencyIds.has(canonicalTaskId(id)))
		.map(({ id, status }) => ({ id, status }));
	return { activeTasks, tasks, archivedDependencyStatuses };
}

async function loadBrowserSnapshot(
	core: Core,
	version: string,
	sections: BrowserExportSections,
): Promise<BrowserSnapshot> {
	const fs = core.fs;
	const config = await fs.loadConfig();
	if (!config) throw new Error("No DevKit project found. Run `devkit init` to initialize.");

	// Task exports use active milestone IDs to distinguish them from archived references.
	const activeMilestones = sections.tasks || sections.milestones ? fs.listMilestones() : Promise.resolve([]);
	const [taskData, docs, decisions, milestones] = await Promise.all([
		sections.tasks ? loadPublishedTasks(core, activeMilestones, Boolean(sections.revision)) : undefined,
		sections.docs ? core.listDocuments() : undefined,
		sections.decisions ? core.listDecisions() : undefined,
		sections.milestones ? activeMilestones : undefined,
	]);
	return {
		version,
		revision: sections.revision,
		capabilities: { browseProjects: true, write: false, manageProjects: false },
		drafts: sections.drafts ? (await fs.listDrafts()).map(taskWithDetails).map(publishedTask) : undefined,
		config: publishedConfig(config, sections),
		architectureMap: sections.architectureMap,
		tasks: taskData?.tasks,
		archivedDependencyStatuses: taskData?.archivedDependencyStatuses,
		taskLinks: taskData && (await publishedTaskLinks(core, taskData.activeTasks, config.statuses, docs, decisions)),
		docs: docs?.map(({ recordSource: _, revision: _revision, ...doc }) => doc),
		decisions: decisions?.map(({ recordSource: _, revision: _revision, ...decision }) => decision),
		milestones,
	};
}

type BrowserAsset = { name: string; contents: Blob };

async function loadBrowserAssets(): Promise<{ html: string; assets: BrowserAsset[] }> {
	if (feature("embedded-browser")) {
		if (!browserBundle.files) throw new Error("The browser bundle has no files.");
		return {
			html: await Bun.file(resolve(import.meta.dir, browserBundle.index)).text(),
			assets: browserBundle.files
				.filter(({ path }) => path !== browserBundle.index)
				.map(({ path }) => ({ name: basename(path), contents: Bun.file(resolve(import.meta.dir, path)) })),
		};
	}

	// Source runs have no embedded bundle. Resolve the build-only plugin at runtime in that case.
	const pluginName = "bun-plugin-tailwind";
	const { default: tailwind }: typeof import("bun-plugin-tailwind") = await import(pluginName);
	const result = await Bun.build({
		entrypoints: [browserBundle.index],
		publicPath: "./",
		minify: true,
		plugins: [tailwind],
		define: { "process.env.NODE_ENV": JSON.stringify("production") },
	});
	const entry = result.outputs.find((file) => file.path === "./index.html");
	if (!entry) throw new Error("The browser bundle has no index.html.");
	return {
		html: await entry.text(),
		assets: result.outputs
			.filter((file) => file !== entry)
			.map((file) => ({ name: basename(file.path), contents: file })),
	};
}

function renderExportPage(html: string, snapshot: BrowserSnapshot, assets: BrowserAsset[]): string {
	const json = JSON.stringify(snapshot).replaceAll("<", "\\u003c");
	const assetNames = new Set(assets.map(({ name }) => name));
	return new HTMLRewriter()
		.on('base[href="/"], script[data-devkit-shell-refresh]', {
			element: (element) => {
				element.remove();
			},
		})
		.on("link[href], script[src]", {
			element: (element) => {
				const attribute = element.tagName === "link" ? "href" : "src";
				const name = basename(element.getAttribute(attribute) ?? "");
				if (assetNames.has(name)) element.setAttribute(attribute, `./${name}`);
			},
		})
		.on("head", {
			element: (element) => {
				element.append(
					`<style>/* ${embeddedNotices()} */</style><meta name="robots" content="noindex"><script type="application/json" id="${BROWSER_SNAPSHOT_ID}">${json}</script>`,
					{ html: true },
				);
			},
		})
		.transform(html);
}

export async function exportBrowserSite(
	core: Core,
	directory: string,
	version: string,
	sections: BrowserExportSections,
): Promise<void> {
	const snapshot = await loadBrowserSnapshot(core, version, sections);
	const selected = new Set(sections.includeProject);
	const projects = selected.size ? await resolveSubprojectTree(core.fs.rootDir, Boolean(sections.revision)) : [];
	const included = projects.filter((project) => selected.has(project.id));
	if (
		included.length !== selected.size ||
		included.some((project) => project.error || (project.parentId && !selected.has(project.parentId)))
	) {
		throw new Error("Include valid registered projects and their parent IDs from the published revision");
	}
	const directories = new Map<string, string>();
	snapshot.workspace = {
		projects: await mapWorkspaceProjects(included, async ({ id, parentId, path }) => {
			const child = new Core(path);
			const data = await loadBrowserSnapshot(child, version, { ...sections, architectureMap: undefined });
			directories.set(id, child.fs.devkitDir);
			return { id, parentId, snapshot: data };
		}),
	};
	if (snapshot.revision && snapshot.architectureMap) {
		const map = validateMap(resolve(directory, snapshot.architectureMap), snapshot.revision, selected);
		snapshot.architectureDigest = map.digest;
		for (const member of snapshot.workspace.projects) {
			if (!map.keys.has(member.id)) continue;
			member.snapshot.architectureMap = snapshot.architectureMap;
			member.snapshot.architectureDigest = map.digest;
		}
	}
	const { html, assets } = await loadBrowserAssets();
	const write = (target: string) => writeBrowserSite(core.fs.devkitDir, target, snapshot, html, assets, directories);
	const parent = dirname(directory);
	await mkdir(parent, { recursive: true });
	await withFileLock(`${directory}.devkit-export.lock`, { requireTarget: parent }, async () => {
		await mkdir(directory, { recursive: true });
		if (!snapshot.revision) {
			if (await Bun.file(resolve(directory, manifestName)).exists())
				throw new Error("Use --revision to replace a pinned publication");
			return write(directory);
		}
		if ((await lstat(directory)).isSymbolicLink()) throw new Error("Cannot publish through a symbolic link");

		const stage = await mkdtemp(resolve(parent, ".devkit-site-"));
		const backup = stage + ".previous";
		try {
			await write(stage);
			const manifest = await publicationManifest(stage, snapshot.revision);
			await Bun.write(resolve(stage, manifestName), JSON.stringify(manifest));
			await checkPublicationDirectory(directory);
			assertActiveLocksHeld();
			await rename(directory, backup);
			try {
				await rename(stage, directory);
			} catch (error) {
				await rename(backup, directory);
				throw error;
			}
			await rm(backup, { recursive: true, force: true });
		} finally {
			await rm(stage, { recursive: true, force: true });
		}
	});
}

async function writeBrowserSite(
	devkitDirectory: string,
	directory: string,
	snapshot: BrowserSnapshot,
	html: string,
	assets: BrowserAsset[],
	directories: Map<string, string>,
): Promise<void> {
	const indexPath = resolve(directory, "index.html");
	const indexFile = Bun.file(indexPath);
	const snapshotMarker = `id="${BROWSER_SNAPSHOT_ID}"`;
	if ((await indexFile.exists()) && !(await indexFile.text()).includes(snapshotMarker)) {
		throw new Error(`The destination already contains an index.html outside a DevKit export: ${indexPath}`);
	}

	const pruneAttachments = await copyBrowserAttachments(devkitDirectory, directory, snapshot, directories);
	await Promise.all(assets.map(({ name, contents }) => Bun.write(resolve(directory, name), contents)));

	// Swap in the new page only after its assets are available.
	const temporaryIndex = resolve(directory, `.devkit-index-${crypto.randomUUID()}.tmp`);
	try {
		await Bun.write(temporaryIndex, renderExportPage(html, snapshot, assets));
		assertActiveLocksHeld();
		await rename(temporaryIndex, indexPath);
		await pruneAttachments();
	} finally {
		await rm(temporaryIndex, { force: true });
	}
}
