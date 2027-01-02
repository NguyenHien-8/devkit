import type { Provider, Tool } from "../domain/provider.ts";
import { sha256 } from "./artifact.ts";
import { execute, type OutputBudget } from "./execute.ts";

export async function probeTool(
	root: string,
	provider: Provider,
	tool: Tool,
	signal: AbortSignal,
	budget: OutputBudget,
) {
	const env = Object.fromEntries(Object.entries(tool.native?.env ?? {}).filter(([, v]) => !v?.includes("{output}")));
	const probe = await execute(root, [tool.bin, ...(provider.versionArgs ?? ["--version"])], signal, env, budget);
	const components: { version?: string; digest: string }[] = [];
	const fail = (reason: string, status: "error" | "invalid-report" | "unavailable" = "unavailable") => ({
		probe,
		components,
		reason,
		status,
		version: null,
	});
	if (probe.incomplete || probe.exitCode !== 0)
		return fail("Tool version probe failed.", tool.native ? "unavailable" : "error");
	let version: string;
	try {
		version = provider.version(probe);
	} catch {
		return tool.native ? fail(provider.requirements) : fail("Invalid tool version.", "invalid-report");
	}
	if (tool.pinned && version !== tool.pinned && !(tool.native && version.startsWith(tool.pinned + ".")))
		return { ...fail("Tool version differs from project requirements."), version };
	for (const component of tool.native?.probes ?? []) {
		const check = await execute(root, [component.bin, ...component.args], signal, env, budget);
		const text = check.stdout + "\n" + check.stderr;
		components.push({ version: /\d+\.\d+(?:\.\d+)?/.exec(text)?.[0], digest: sha256(text) });
		if (check.exitCode || check.incomplete || !new RegExp(component.pattern, "im").test(text))
			return { ...fail(provider.requirements), version };
	}
	return { probe, components, version, status: "passed" as const, reason: undefined };
}
