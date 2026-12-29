import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { EMPTY_WORK_SOURCE, type WorkSource } from "@devkit/work-source";
import type { Core } from "../../../app/devkit.ts";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { FileSystem } from "../../../infrastructure/storage/operations.ts";
import { watchProjectRecords } from "../../../infrastructure/storage/watch-project-records.ts";
import { readWorkspaceProjects, type WorkspaceProject } from "../../../infrastructure/storage/workspace.ts";
import { readProjectTaskList } from "../../workspaces/services/workspace.ts";
import { architectureSnapshot } from "./architecture-snapshot.ts";
export function architectureWorkSource(core: Core): WorkSource {
	return {
		watch(onChange) {
			return { close: watchProjectRecords(core.filesystem, onChange, () => {}) };
		},
		async readItem(taskId) {
			const task = await core.loadTaskById(taskId, { includeCrossBranch: false });
			if (!task) throw new Error("Task not found");
			return {
				id: task.id,
				description: task.description ?? "",
				acceptanceCriteria: (task.acceptanceCriteriaItems ?? []).map((item) => ({
					text: item.text,
					checked: item.checked,
				})),
				definitionOfDone: (task.definitionOfDoneItems ?? []).map((item) => ({
					text: item.text,
					checked: item.checked,
				})),
				implementationPlan: task.implementationPlan ?? "",
				implementationNotes: task.implementationNotes ?? "",
				comments: (task.comments ?? []).map((comment) => ({
					body: comment.body,
					createdAt: comment.createdDate,
					author: comment.author ?? "",
				})),
			};
		},
		async read() {
			const data = await readProjectTaskList(core).catch(() => null);
			if (!data) return EMPTY_WORK_SOURCE.read();
			return architectureSnapshot(data);
		},
	};
}

/** Use architecture-only topology when DevKit has no workspace. */
export async function architectureRegistry(root: string, entries?: readonly WorkspaceProject[]) {
	if (!entries && !resolveDevKitDirectory(root).configPath) return;
	const projects = entries ?? (await readWorkspaceProjects(root));
	if (!entries && !projects.length) {
		const config = await new FileSystem(root).loadConfig();
		if (config?.projects === undefined) return;
	}
	const canonical = await realpath(root);
	const children: WorkspaceProject[] = [];
	const registry = new Map<string, WorkspaceProject[]>([
		[canonical, children],
		[resolve(root), children],
	]);
	const members = projects.filter((project) => !project.error && project.id !== ".");
	const paths = new Map(members.map((project) => [project.id, project.path]));
	for (const project of members) registry.set(project.path, []);
	for (const project of members) {
		const parent = project.parentId ? paths.get(project.parentId) : canonical;
		if (parent) registry.get(parent)?.push(project);
	}
	const { applyTopology } = await import("@devkit/architecture");
	return applyTopology(registry);
}
