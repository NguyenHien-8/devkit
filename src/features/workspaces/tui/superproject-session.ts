import { Core } from "../../../app/devkit.ts";
import { runDevKitTuiShell } from "../../../app/tui/app-shell.ts";
import type { TuiTabId } from "../../../app/tui/top-nav.ts";
import { readWorkspaceProjects } from "../../../infrastructure/storage/workspace.ts";
import type { Task } from "../../tasks/types/tasks.ts";
import { loadWorkspaceOverviewViewModel, printPlainWorkspaceOverview } from "./superproject-overview-model.ts";

type SessionView = "projects" | "kanban" | "task-list" | "task-detail";

export async function openSubprojectUnifiedSession(
	workspaceRoot: string,
	initialProjectId: string | undefined,
	initialView: SessionView,
	selectedTask?: Task,
	milestoneMode?: boolean,
): Promise<void> {
	const entries = await readWorkspaceProjects(workspaceRoot);
	let activeId = initialProjectId;
	if (activeId && activeId !== "." && !entries.some((item) => item.id === activeId && !item.error)) {
		activeId = undefined;
	}

	let core = new Core(workspaceRoot);
	let projectBadge: string | undefined;
	if (activeId) {
		const entry = entries.find((item) => item.id === activeId);
		const targetPath = activeId === "." ? workspaceRoot : entry?.path;
		if (targetPath) {
			core = new Core(targetPath, { workspaceRoot });
			const config = await core.filesystem.loadConfig();
			const badgeName = entry?.name ?? config?.projectName ?? activeId;
			projectBadge = activeId === "." ? `${badgeName} (root)` : `${badgeName} (${activeId})`;
		} else {
			activeId = undefined;
		}
	}

	const initialTab: TuiTabId = initialView === "projects" ? "overview" : initialView === "kanban" ? "kanban" : "tasks";

	await runDevKitTuiShell({
		core,
		workspaceRoot,
		initialProjectId: activeId,
		initialTab,
		selectedTask,
		startWithDetailFocus: initialView === "task-detail",
		milestoneMode,
		projectBadge,
		exitOnQuit: true,
	});
}

export async function runSuperprojectBoardTui(workspaceRoot: string, options: { milestones?: boolean }): Promise<void> {
	await runWorkspaceView(workspaceRoot, "kanban", options.milestones);
}
export async function runWorkspaceView(
	workspaceRoot: string,
	view: "projects" | "kanban",
	milestones?: boolean,
): Promise<void> {
	if (!process.stdout.isTTY) {
		const vm = await loadWorkspaceOverviewViewModel(workspaceRoot);
		printPlainWorkspaceOverview(vm.rootTitle, vm.rows, vm.totalRepos, vm.totalOpen, vm.totalDone, vm.totalTasks);
		return;
	}
	await openSubprojectUnifiedSession(workspaceRoot, undefined, view, undefined, milestones);
}
