import { existsSync } from "node:fs";
import { delimiter, isAbsolute, join, relative } from "node:path";
import type { NativePlan, Project, Provider, Selection, Tool } from "../domain/provider.ts";
import { artifact } from "../services/artifact.ts";
import { scopedFile } from "../services/project.ts";

export const output = "{output}";
export function present(p: Project, ...names: string[]) {
	return names.some((n) => existsSync(join(p.root, n)));
}
export async function input(p: Project, path: string) {
	return artifact(await scopedFile(p, path), 4 * 1024 * 1024);
}
export async function fileArg(p: Project, file?: string) {
	if (!file) return [];
	const name = relative(p.root, await scopedFile(p, file)).replaceAll("\\", "/");
	if (/[*?{}[\]\r\n]/.test(name)) throw Error("Select a literal test file.");
	return ["./" + name];
}
export async function binary(p: Project, name: string, local: string[] = []) {
	for (const path of local) if (present(p, path)) return scopedFile(p, path);
	const path = process.env.PATH?.split(delimiter).filter(isAbsolute).join(delimiter);
	return path ? (Bun.which(name, { PATH: path, cwd: p.root }) ?? undefined) : undefined;
}
export function counts(passed: number, failed = 0, skipped = 0, todo = 0) {
	if (![passed, failed, skipped, todo].every((n) => Number.isSafeInteger(n) && n >= 0) || (!passed && !failed))
		throw Error("Missing executed tests.");
	return { findings: [], summary: { passed, failed, skipped, todo } };
}
export type Recipe = { bin: string; pinned?: string; native: NativePlan };
export function native(
	id: string,
	tool: string,
	languages: string[],
	requirements: string,
	range: [number, number],
	match: (project: Project) => boolean,
	recipe: (project: Project, request: Selection, coverage: boolean) => Promise<Recipe | undefined>,
	parse: Provider["parse"],
	versionArgs = ["--version"],
	independentPackages = false,
): Provider {
	return {
		id,
		tool,
		languages,
		requirements,
		capabilities: ["test", "coverage"],
		native: true,
		matches: match,
		independentPackages,
		versionArgs,
		async discover(project, request): Promise<Tool | undefined> {
			if (!match(project) && request.provider !== id && request.check !== id) return;
			const found = await recipe(project, request, !!(request.coverage || request.capabilities?.includes("coverage")));
			if (!found) return;
			return { ...found, args: found.native.steps.find((s) => s.phase === "test")?.args ?? [] };
		},
		version(output) {
			const m = /\b(?:v|go)?(\d+)\.(\d+)(?:\.(\d+))?/.exec(output.stdout + "\n" + output.stderr);
			if (!m || Number(m[1]) < range[0] || Number(m[1]) > range[1]) throw Error("Unsupported " + tool + " version.");
			return [m[1], m[2], m[3] ?? "0"].join(".");
		},
		parse,
		async inputs(_project, _request, c) {
			// Installed runtimes, plugins and caches are not fully described by a lockfile.
			c.limit("native-toolchain");
		},
	};
}
