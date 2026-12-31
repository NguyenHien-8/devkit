import { isAbsolute, relative, sep } from "node:path";
import type { Core } from "../../../app/devkit.ts";

export type Invocation = { name: string; args: string[]; env?: Record<string, string | null> };

export async function testPlan(core: Core, root: string, text: string) {
	const plan: unknown = JSON.parse(text);
	if (!Array.isArray(plan) || !plan.length) throw new Error("Empty test profile.");
	const names = new Set<string>();
	const paths = new Set<string>();
	const runs: Invocation[] = [];
	for (const { name, files, args = [], env = {} } of plan) {
		if (typeof name !== "string" || !/^[\w-]+$/.test(name) || names.has(name) || !Array.isArray(files) || !files.length)
			throw new Error("Invalid test pass.");
		names.add(name);
		if (
			!Array.isArray(args) ||
			!args.every(
				(arg) =>
					typeof arg === "string" && /^(?:--isolate|--parallel(?:=\d+)?|--(?:timeout|max-concurrency)=\d+)$/.test(arg),
			)
		)
			throw new Error("Invalid Bun test arguments.");
		if (
			!env ||
			Array.isArray(env) ||
			typeof env !== "object" ||
			Object.entries(env).some(
				([k, v]) => !/^(?:[A-Z0-9]+_)*TEST_[A-Z0-9_]+$/.test(k) || (v !== null && typeof v !== "string"),
			)
		)
			throw new Error("Invalid test environment.");
		const selected: string[] = [];
		for (const file of files) {
			if (typeof file !== "string" || isAbsolute(file)) throw new Error("Expected a relative test path.");
			const { filePath } = await core.fs.resolveProjectFile(file);
			if (paths.has(filePath)) throw new Error("Duplicate test in profile.");
			paths.add(filePath);
			selected.push("./" + relative(root, filePath).split(sep).join("/"));
		}
		runs.push({ name, env, args: ["--no-install", "test", ...selected, ...args] });
	}
	return runs;
}
