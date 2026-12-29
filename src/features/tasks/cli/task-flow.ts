import { JSON_SCHEMA_VERSION, printJson } from "../../../app/cli/json-output.ts";
import { Core } from "../../../app/devkit.ts";
import { commandWorkspaceRead } from "../../workspaces/cli/subproject-read.ts";
import { createWorkspaceMilestoneFilter } from "../../workspaces/domain/workspace-milestone-filter.ts";
import { loadReadableScopes } from "../../workspaces/services/superproject-queries.ts";
import { readProjectTaskList } from "../../workspaces/services/workspace.ts";
import { buildTaskFlow } from "../domain/task-flow.ts";
import { formatFlow } from "./format-flow.ts";

export async function runTaskFlow(root: string, workspace: boolean, json: boolean, milestone?: string) {
	const scopes = workspace
		? await loadReadableScopes(commandWorkspaceRead(root))
		: [{ id: process.env.DEVKIT_ACTIVE_SUBPROJECT ?? ".", root }];
	const projects = [];
	for (const scope of scopes) {
		const core = new Core(scope.root);
		projects.push({ ...scope, core, ...(await readProjectTaskList(core)) });
	}
	const inMilestone = milestone?.trim() ? await createWorkspaceMilestoneFilter(milestone, projects) : () => true;
	const flows = projects.map(({ id, root, config, tasks }) => {
		const matching = tasks.filter((task) => inMilestone(root, task));
		const flow = buildTaskFlow(tasks, new Set(matching.map((task) => task.id)), config.priorities);
		return { project: id, name: config.projectName, ...flow };
	});
	if (json) {
		printJson({ schemaVersion: JSON_SCHEMA_VERSION, kind: "task-flow", projects: flows });
		return;
	}
	console.log(
		flows.map((flow) => (workspace ? `${flow.name} [${flow.project}]\n` : "") + formatFlow(flow)).join("\n\n"),
	);
}
