import type { Project, Provider, Selection, Tool } from "../domain/provider.ts";
import { execute, type OutputBudget } from "./execute.ts";
import { fingerprint } from "./fingerprint.ts";
import { projectContext } from "./project.ts";

// Only from authorized execution. Passive checks never run the native discovery script.
export async function rediscover(
	project: Project,
	provider: Provider,
	tool: Tool,
	request: Selection,
	signal: AbortSignal,
	budget?: OutputBudget,
) {
	if (!provider.profile || !request.profile) throw new Error("Profile unavailable.");
	const output = await execute(project.root, [tool.bin, ...tool.args], signal, {}, budget);
	if (output.exitCode || output.incomplete) return;
	const passes = await provider.profile.parse(project, output.stdout);
	const after = await projectContext(project.core, request.packageRoot);
	if (after.project !== project.project || !passes.length) return;
	return { ...(await fingerprint(after, provider, tool, request, passes, signal)), project: after.project };
}
