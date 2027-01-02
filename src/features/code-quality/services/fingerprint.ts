import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { isWithin } from "../../../shared/path-within.ts";
import { inventoryVersion } from "../domain/inventory.ts";
import type { Invocation, ProfileSelection, Project, Provider, Selection, Tool } from "../domain/provider.ts";
import { digest, sourcePaths } from "./scope.ts";

export async function fingerprint(
	project: Project,
	provider: Provider,
	tool: Tool,
	request: Selection,
	plan?: Invocation[] | ProfileSelection,
	signal = new AbortController().signal,
	paths?: string[],
) {
	const { core, root, policy } = project;
	const passes = Array.isArray(plan) ? plan : undefined;
	const selection = Array.isArray(plan) ? provider.profile?.select(plan) : plan;
	const hash = createHash("sha256");
	const seen = new Set<string>();
	const reasons = new Set<string>();
	const record = (value: unknown) => {
		hash.update(JSON.stringify(value));
	};
	record([
		provider.id,
		root,
		// Preserve the original provider fingerprint for projects without profiles.
		Object.fromEntries(
			Object.entries(policy).filter(([name]) => name !== "profiles" && name !== "policies" && name !== "coverageGates"),
		),
		process.platform,
		process.arch,
		selection?.digest,
		selection?.passes,
		request.file,
		request.profile,
	]);
	async function include(path: string, external = false) {
		signal?.throwIfAborted();
		const absolute = resolve(root, path);
		if (!external && !isWithin(root, absolute)) {
			reasons.add("outside-project");
			return;
		}
		if (!existsSync(absolute)) {
			hash.update(JSON.stringify([path, null]));
			return;
		}
		try {
			const physical = external ? await realpath(absolute) : (await core.fs.resolveProjectFile(absolute)).filePath;
			hash.update(JSON.stringify([absolute, physical]));
			if (!external && !isWithin(root, physical)) throw new Error("Input outside package.");
			if (seen.has(physical)) return physical;
			if (!(await lstat(physical)).isFile()) throw new Error("Expected a regular input.");
			hash.update(await digest(physical, signal));
			seen.add(physical);
			return physical;
		} catch {
			reasons.add("unreadable-input");
		}
	}
	const { bin } = tool;
	record([
		bin,
		tool.args,
		tool.pinned,
		provider.versionArgs,
		Boolean(request.coverage || request.capabilities?.includes("coverage")),
	]);

	let inventory = paths;
	if (request.coverage || request.capabilities?.includes("coverage")) {
		inventory ??= await sourcePaths(root, signal).catch(() => undefined);
		if (!inventory) reasons.add("unverified-inventory");
		record([inventoryVersion, inventory?.slice().sort()]);
	}
	if (tool.native) {
		record(tool.native);
		for (const path of tool.native.assets ?? [])
			if (!(await include(path, true))) throw Error("Cannot fingerprint runtime asset.");
		for (const path of tool.native.inputs ?? []) await include(path);
		for (const step of [...tool.native.steps, ...(tool.native.probes ?? [])])
			if (step.bin !== bin && !step.bin.startsWith("{output}")) {
				if (!(await include(step.bin, true))) throw Error("Cannot fingerprint native component.");
			}
	}
	const executable = await digest(bin, signal);
	record(executable);
	if (root !== project.source) reasons.add("package-context");
	await provider.inputs(
		project,
		request,
		{
			include,
			record,
			limit: (reason) => reasons.add(reason),
			signal,
			paths: async () => inventory ?? sourcePaths(root, signal),
		},
		selection,
		passes,
	);
	signal.throwIfAborted();
	return { fingerprint: hash.digest("hex"), executable, limitations: [...reasons].sort(), selection };
}
