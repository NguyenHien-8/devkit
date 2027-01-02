import { existsSync } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { isWithin } from "../../../shared/path-within.ts";
import {
	type Capability,
	capabilities,
	type ExecutionPlan,
	type Project,
	type Provider,
	qualityVersion,
	type Selection,
	type Tool,
} from "../domain/provider.ts";
import { dart, php, ruby, swift } from "../providers/additional.ts";
import { biome, test, types } from "../providers/javascript.ts";
import { dotnet, go, jacoco } from "../providers/managed.ts";
import { node, vitest } from "../providers/node.ts";
import { compiler, python, rust } from "../providers/systems.ts";
export function registry(providers: readonly Provider[]) {
	const ids = new Set<string>();
	for (const provider of providers) {
		if (
			!/^[a-z][a-z0-9-]*$/.test(provider.id) ||
			ids.has(provider.id) ||
			!provider.capabilities.length ||
			new Set(provider.capabilities).size !== provider.capabilities.length ||
			provider.capabilities.some((c) => !capabilities.includes(c))
		)
			throw new Error("Invalid or duplicate provider: " + provider.id);
		ids.add(provider.id);
	}
	return [...providers].sort((a, b) => a.id.localeCompare(b.id));
}
export const builtins = registry([
	swift,
	dart(true),
	dart(false),
	php,
	ruby,
	go,
	dotnet,
	jacoco(true),
	jacoco(false),
	compiler(true),
	compiler(false),
	python(true),
	python(false),
	rust,
	biome,
	types,
	test,
	node,
	vitest("v8"),
	vitest("istanbul"),
]);
export function validateOptions(request: Selection) {
	if (request.schemaVersion !== undefined && request.schemaVersion !== qualityVersion)
		throw new Error("Unsupported quality request version.");
	const { file, profile } = request;
	if (file !== undefined && !file.trim()) throw new Error("Specify a test file.");
	if (profile !== undefined && (file !== undefined || !/^[a-zA-Z0-9][\w-]*$/.test(profile)))
		throw new Error("Choose one named profile or one file.");
	if (request.capabilities?.some((c) => !capabilities.includes(c))) throw new Error("Unknown quality capability.");
	if (request.provider && request.check && request.provider !== request.check)
		throw new Error("Conflicting provider selection.");
}
export function validateArgs(args: string[]) {
	if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string" || arg.includes("\0")))
		throw new Error("Invalid tool arguments.");
}
export async function discover(project: Project, provider: Provider, request: Selection): Promise<Tool | undefined> {
	const tool = await provider.discover(project, request);
	if (!tool) return;
	return validateTool(project, provider, tool);
}
export async function validateTool(project: Project, provider: Provider, tool: Tool) {
	validateArgs(tool.args);
	validateArgs(provider.versionArgs ?? []);
	if (!isAbsolute(tool.bin) || !(await stat(tool.bin)).isFile())
		throw new Error("Expected an absolute executable file.");
	if (tool.native) {
		if (
			tool.native.steps.filter((s) => s.phase === "test").length !== 1 ||
			!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*(?:\.[a-z0-9]+)+$/i.test(tool.native.report.file)
		)
			throw Error("Invalid native plan.");
		for (const step of [...tool.native.steps, ...(tool.native.probes ?? [])]) {
			validateArgs(step.args);
			if (step.bin.startsWith("{output}/") && /^\{output\}\/[\w.-]+$/.test(step.bin)) continue;
			if (
				!isAbsolute(step.bin) ||
				!(await stat(step.bin)).isFile() ||
				(isWithin(project.source, step.bin) && !isWithin(project.root, await realpath(step.bin)))
			)
				throw Error("Unsafe tool component.");
		}
	}
	const bin = await realpath(tool.bin);
	if (isWithin(project.source, tool.bin) && !isWithin(project.root, bin)) throw new Error("Unsafe tool location.");
	return { ...tool, bin };
}
export async function selectPlan(
	project: Project,
	request: Selection,
	providers: readonly Provider[] = builtins,
): Promise<ExecutionPlan> {
	validateOptions(request);
	const wanted = new Set<Capability>(request.capabilities ?? []);
	if (request.coverage) wanted.add("coverage");
	if (wanted.has("coverage")) wanted.add("test");
	if (wanted.has("format")) throw new Error("Source mutation is unsupported. Use format-check.");
	const explicit = request.check ?? request.provider;
	if (!wanted.size && !explicit) throw new Error("Choose a quality capability.");
	const configured = new Set([...wanted].flatMap((c) => project.policy.providers?.[c] ?? []));
	if (!explicit && configured.size > 1)
		throw new Error("Conflicting configured providers. Select one provider explicitly.");
	const id = explicit ?? [...configured][0];
	const testOptions = request.file !== undefined || request.profile !== undefined;
	if (testOptions && wanted.size && !wanted.has("test")) throw new Error("Only test accepts --file or --profile.");
	const candidates = providers.filter(
		(p) =>
			(!id || p.id === id) &&
			[...wanted].every((c) => p.capabilities.includes(c)) &&
			(!testOptions || p.capabilities.includes("test")) &&
			(!request.profile || p.profile) &&
			(!wanted.has("coverage") || p.reports || p.native),
	);
	if (!candidates.length)
		throw new Error("Unsupported capability or incompatible provider: " + [id, ...wanted].filter(Boolean).join(", "));
	const plans: ExecutionPlan[] = [];
	for (const provider of candidates) {
		const tool = await discover(project, provider, id ? { ...request, provider: id } : request);
		if (!tool) continue;
		const selected =
			tool.produces ??
			(wanted.size ? [...wanted] : provider.capabilities.filter((c) => c !== "coverage" && c !== "format"));
		if (
			!selected.length ||
			(!wanted.size && !tool.produces && selected.length > 1) ||
			new Set(selected).size !== selected.length ||
			selected.some((c) => c === "format" || !provider.capabilities.includes(c)) ||
			[...wanted].some((c) => !selected.includes(c)) ||
			selected.includes("coverage") !== wanted.has("coverage")
		)
			throw new Error("Provider cannot produce requested read-only results.");
		plans.push({ provider, tool, capabilities: selected, version: qualityVersion, coverage: wanted.has("coverage") });
	}
	if (
		!id &&
		candidates.some((p) => p.matches?.(project)) &&
		!["bun.lock", "bun.lockb", "bunfig.toml"].some((f) => existsSync(join(project.root, f)))
	) {
		const fallback = plans.findIndex((p) => p.provider === test);
		if (fallback !== -1) plans.splice(fallback, 1);
	}
	if (plans.length > 1)
		throw new Error("Ambiguous providers: " + plans.map((p) => p.provider.id).join(", ") + ". Use --provider.");
	const plan = plans[0];
	if (!plan) {
		const relevant = candidates.filter((p) => p.matches?.(project));
		throw new Unavailable((relevant.length ? relevant : candidates).map((p) => p.requirements).join(" or "));
	}
	return plan;
}
export class Unavailable extends Error {}
