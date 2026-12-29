import { runWorkspaceView } from "./superproject-session.ts";
export function runSuperprojectOverviewTui(workspaceRoot: string): Promise<void> {
	return runWorkspaceView(workspaceRoot, "projects");
}
