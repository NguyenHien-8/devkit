import { createHash } from "node:crypto";
import { isAbsolute, relative, sep } from "node:path";
import type { Invocation, Project } from "../domain/provider.ts";
import { scopedFile } from "../services/project.ts";

export const testExecutable = /(?:^|_)TEST_(?:BINARY|CLI(?:_BUNDLE|_PATH|_RUNTIME)?|EXECUTABLE)$/i;

// Only resolved project-relative executable references may accompany the opaque plan identity.
export function profileSelection(plan: Invocation[]) {
	return {
		executables: [] as { path: string; bundle: boolean }[],
		digest: createHash("sha256").update(JSON.stringify(plan)).digest("hex"),
		passes: plan.map(({ name, args }) => ({
			name,
			files: args.filter((arg) => arg.startsWith("./")).map((arg) => arg.slice(2)),
			flags: args.slice(2).filter((arg) => !arg.startsWith("./")),
		})),
	};
}

export async function testPlan(project: Project, text: string) {
	const { root } = project;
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
		for (const [key, value] of Object.entries(env)) {
			if (typeof value !== "string") continue;
			if (value.includes("\0")) throw new Error("Invalid test environment.");
			if (testExecutable.test(key)) {
				if (isAbsolute(value) || !value.trim()) throw new Error("Expected a project-relative executable.");
				await scopedFile(project, value);
			}
		}
		const selected: string[] = [];
		for (const file of files) {
			if (typeof file !== "string" || isAbsolute(file)) throw new Error("Expected a relative test path.");
			const filePath = await scopedFile(project, file);
			if (paths.has(filePath)) throw new Error("Duplicate test in profile.");
			paths.add(filePath);
			selected.push("./" + relative(root, filePath).split(sep).join("/"));
		}
		runs.push({ name, env, args: ["--no-install", "test", ...selected, ...args] });
	}
	return runs;
}
