import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { currentGitRevision, inspectArchitecture, repositoryListing } from "@devkit/architecture";
import { directory, inside, scanSource } from "../../../../shared/external-storage.ts";
import { getRevision } from "../../../shared/revision.ts";
import type { Scope } from "../../workspaces/services/scopes.ts";
import { architectureRegistry } from "./architecture-work.ts";

interface Evidence {
	provides: string[];
	uses: { key: string; kind: "dependency" | "import" | "endpoint" }[];
}
const cache = new Map<string, { stamp: string; evidence: Evidence }>();
function endpoints(text: string): string[] {
	const spec = JSON.parse(text);
	if (!spec.openapi) return [];
	return Object.keys(spec.paths ?? {})
		.filter((path) => path.startsWith("/") && spec.paths[path]?.get && typeof spec.paths[path].get === "object")
		.map((path) => `GET ${path}`);
}
function analyze(files: Map<string, string>) {
	const evidence: Evidence = { provides: [], uses: [] };
	const manifest = files.get("package.json");
	if (manifest) {
		const pkg = JSON.parse(manifest);
		if (typeof pkg.name === "string") evidence.provides.push(pkg.name);
		for (const key of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies }))
			evidence.uses.push({ key, kind: "dependency" });
	}
	const ts = new Bun.Transpiler({ loader: "ts" });
	const tsx = new Bun.Transpiler({ loader: "tsx" });
	for (const [file, text] of files) {
		if (/(^|\/)openapi\.json$/i.test(file)) {
			evidence.provides.push(...endpoints(text));
			continue;
		}
		if (file === "package.json") continue;
		const parser = file.endsWith("x") ? tsx : ts;
		try {
			for (const { path } of parser.scanImports(text)) {
				if (path.startsWith(".") || path.startsWith("/")) continue;
				evidence.uses.push({
					kind: "import",
					key: path
						.split("/")
						.slice(0, path.startsWith("@") ? 2 : 1)
						.join("/"),
				});
			}
		} catch {
			continue;
		}
		for (const match of text.matchAll(/\bfetch\(\s*["'](\/[^"'?#]*)["']\s*\)/g))
			evidence.uses.push({ kind: "endpoint", key: "GET " + match[1] });
	}
	return evidence;
}

async function repositoryEvidence(entry: Scope, signal?: AbortSignal) {
	const root = scanSource(entry.path);
	const head = await currentGitRevision(root, true).catch(() => null);
	const files = new Map<string, string>();
	for (const file of await repositoryListing(entry.path)) {
		signal?.throwIfAborted();
		if (file !== "package.json" && !/(^|\/)openapi\.json$|\.[cm]?[jt]sx?$/i.test(file)) continue;
		const path = join(root, file);
		const info = await lstat(path);
		if (!info.isFile() || info.nlink !== 1 || info.size > 2_000_000 || !inside(root, directory(join(path, ".."))))
			continue;
		files.set(file, await readFile(path, "utf8"));
	}
	if (root !== scanSource(entry.path) || head !== (await currentGitRevision(root, true).catch(() => null)))
		throw new Error("Repository changed during inspection.");
	const stamp = getRevision(JSON.stringify([entry.revision, head, ...files]));
	const prior = cache.get(entry.path);
	const evidence = prior?.stamp === stamp ? prior.evidence : analyze(files);
	cache.set(entry.path, { stamp, evidence });
	return { id: entry.id, head, evidence };
}

export async function scopeMap(entries: Scope[], signal?: AbortSignal) {
	const [root, ...children] = entries;
	if (!root || entries.some((entry) => entry.error)) throw new Error("Select a readable scope.");
	const registry = await architectureRegistry(
		root.path,
		children.map((e) => (e.parentId === root.id ? { ...e, parentId: undefined } : e)),
	);
	const graph = await inspectArchitecture(root.path, registry);
	const repositories = [];
	for (const entry of entries) {
		if (entry.sourceRoot && !entry.sourceUnavailable) repositories.push(await repositoryEvidence(entry, signal));
	}
	const relationships = [];
	for (const { id, evidence } of repositories) {
		for (const { key, kind } of evidence.uses) {
			const providers = repositories.filter((other) => other.id !== id && other.evidence.provides.includes(key));
			if (!providers.length) continue;
			const target = providers.length === 1 ? providers[0]?.id : undefined;
			relationships.push({ source: id, target, kind, status: target ? "inferred" : "unresolved" });
		}
	}
	return {
		graph,
		revisions: repositories.map(({ id, head }) => ({ id, head })),
		evidence: [...new Map(relationships.map((edge) => [JSON.stringify(edge), edge])).values()],
	};
}
