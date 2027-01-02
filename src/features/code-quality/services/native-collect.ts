import { lstat, readdir, realpath, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { type LineMap, source } from "../domain/coverage.ts";
import { parseCoverage, type Units, validateLocations } from "../domain/coverage-readers.ts";
import type { NativePlan } from "../domain/provider.ts";
import type { Output } from "../domain/reports.ts";
import { artifact, sha256 } from "./artifact.ts";
import { execute, type OutputBudget } from "./execute.ts";
import { assertOwner } from "./project.ts";
import { validateArgs } from "./selection.ts";

export async function nativeSteps(
	root: string,
	plan: NativePlan,
	folder: string,
	signal: AbortSignal,
	budget: OutputBudget,
) {
	const expand = (s: string) => s.replaceAll("{output}", () => folder.replaceAll("\\", "/"));
	const log: NonNullable<Output["steps"]> = [];
	let tests: Output | undefined;
	for (const step of plan.steps) {
		const args = step.args.map(expand);
		validateArgs(args);
		const env = Object.fromEntries(
			Object.entries({ ...plan.env, ...step.env }).map(([k, v]) => [k, v === null ? null : expand(v)]),
		);
		const start = performance.now();
		const bin = expand(step.bin);
		if (
			bin !== step.bin &&
			(relative(bin, await realpath(bin)) || !(await lstat(bin)).isFile() || (await lstat(bin)).nlink !== 1)
		)
			throw Error("Invalid compiled test program.");
		const result = await execute(root, [bin, ...args], signal, env, budget);
		log.push({ phase: step.phase, durationMs: Math.round(performance.now() - start), ...result });
		if (step.phase === "test") tests = result;
		if (step.stdoutReport && !result.incomplete && !result.exitCode)
			await writeFile(join(folder, plan.report.file), result.stdout, { flag: "wx" });
		if (result.exitCode || result.incomplete || budget.exceeded || signal.aborted) return { ...result, steps: log };
	}
	if (!tests) throw Error("Missing test step.");
	return { ...tests, steps: log };
}
export async function nativeCoverage(
	root: string,
	folder: string,
	plan: NativePlan,
	lines: LineMap,
	measurements: (Units & { content: string })[],
	raw: Output,
	budget: OutputBudget,
	signal?: AbortSignal,
) {
	const descriptor = plan.report;
	let path = join(folder, descriptor.file);
	if (descriptor.swift) {
		const entries: string[] = [];
		for await (const file of new Bun.Glob("scratch/*/debug/codecov/*.json").scan({
			cwd: folder,
			followSymlinks: false,
		})) {
			entries.push(file);
			if (entries.length > 1) throw Error("Ambiguous SwiftPM coverage.");
		}
		if (!entries[0]) throw Error("Missing SwiftPM coverage.");
		path = join(folder, entries[0]);
	}
	if (descriptor.attachment) {
		const children = (await readdir(folder, { withFileTypes: true })).filter(
			(d) => d.isDirectory() && /^[0-9a-f-]{36}$/i.test(d.name),
		);
		if (children.length !== 1 || !children[0]) throw Error("Require one collector attachment.");
		path = join(folder, children[0].name, descriptor.file);
	}
	if (relative(path, await realpath(path))) throw Error("Aliased report.");
	const text = await artifact(path, undefined, budget, signal);
	raw.report = text;
	const parsed = parseCoverage(descriptor.format, text);
	const folders = new Set<string>();
	const seen = new Set<string>();
	for (const f of parsed.files) {
		let name = f.path;
		if (descriptor.prefix) {
			if (!name.startsWith(descriptor.prefix)) throw Error("Unexpected module.");
			name = name.slice(descriptor.prefix.length);
		}
		const paths = (descriptor.roots ?? [""]).flatMap((dir) => {
			const id = source(root, dir ? dir + "/" + name : name);
			return id ? [id] : [];
		});
		const id = paths[0];
		if (!id || paths.length !== 1 || seen.has(id)) throw Error("Unresolved or duplicate source.");
		seen.add(id);
		const abs = resolve(root, id);
		const parent = dirname(abs);
		if (!folders.has(parent)) {
			await assertOwner(root, parent);
			folders.add(parent);
		}
		const code = await artifact(abs, 16 * 1024 * 1024, undefined, signal);
		validateLocations(f, code);
		if (f.lines.size) lines.set(id, new Map([...f.lines].map(([n, hits]) => [n, !!hits])));
		measurements.push({ ...f, path: id, content: sha256(code) });
	}
	if (!measurements.length) throw Error("No measurements.");
	return {
		summaryMetric: descriptor.summaryMetric,
		format: parsed.format,
		reportVersion: parsed.reportVersion,
		digest: sha256(text),
	};
}
