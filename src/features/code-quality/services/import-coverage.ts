import { dirname, resolve, win32 } from "node:path";
import type { Core } from "../../../app/devkit.ts";
import { aggregateCoverage, type Campaign, type Measurement, type Origin } from "../domain/campaign.ts";
import { source } from "../domain/coverage.ts";
import {
	maxReportBytes,
	modelVersion,
	parseCoverage,
	reportBudget,
	type Units,
	validateLocations,
} from "../domain/coverage-readers.ts";
import { sourceInventory } from "../domain/inventory.ts";
import { object, parseJson } from "../domain/readers/model.ts";
import { artifact, sha256 } from "./artifact.ts";
import { patchCoverage } from "./patch.ts";
import { assertOwner, projectContext } from "./project.ts";
import { revision, sourcePaths } from "./scope.ts";

type Mapping = { path: string; sha256: string; lineMap?: Record<string, number> };
type Import = {
	sourceRoot?: string;
	origin: Omit<Origin, "format"> & { format?: Origin["format"] | "auto" };
	file: string;
	languages: string[];
	sources: Record<string, Mapping>;
};
type Manifest = Campaign & { schemaVersion: 1; reports: Import[] };
function local(path: string) {
	if (
		typeof path !== "string" ||
		/[:\\\0\r\n]/.test(path) ||
		win32.isAbsolute(path) ||
		path.split("/").some((p) => !p || p === ".." || p === "." || p.toLowerCase() === ".git")
	)
		throw new Error("Use a canonical repository path.");
	return path;
}
function remap(file: Units, mapping: Mapping) {
	const table = mapping.lineMap;
	if (table === undefined) return file;
	object(table);
	if (
		!file.lines.size ||
		file.events?.length ||
		file.excludedLines?.length ||
		file.totals ||
		file.functions ||
		file.branches ||
		Object.keys(table).length !== file.lines.size
	)
		throw new Error("Require exact line-only source map.");
	const lines: Units["lines"] = new Map();
	const checksums = file.checksums && new Map<number, string>();
	for (const [line, hits] of file.lines) {
		const to = table[String(line)];
		if (!to || !Number.isSafeInteger(to) || to < 1 || lines.has(to))
			throw new Error("Missing or ambiguous mapped line.");
		lines.set(to, hits);
		const checksum = file.checksums?.get(line);
		if (checksum) checksums?.set(to, checksum);
	}
	return { ...file, lines, checksums };
}
export async function importCoverage(core: Core, manifest?: string, base?: string) {
	const project = await projectContext(core);
	const { root, project: owner } = project;
	const before = await revision(root);
	if (!before?.head || before.hidden || before.submodules) throw new Error("Need an observable Git revision.");
	if (!manifest) return { schemaVersion: 1, owner, repository: owner, revision: before.head, dirty: before.dirty };
	if (before.dirty) throw new Error("Import requires clean sources and ignored report files.");
	async function read(path: string, limit: number) {
		const file = resolve(root, local(path));
		await assertOwner(root, dirname(file));
		return artifact(file, limit);
	}
	const input = parseJson(await read(manifest, 4 * 1024 * 1024)) as Manifest;
	const budget = reportBudget();
	if (
		input.schemaVersion !== 1 ||
		input.owner !== owner ||
		input.repository !== owner ||
		input.revision !== before.head ||
		!Array.isArray(input.expected) ||
		input.expected.length > 64 ||
		!Array.isArray(input.reports) ||
		input.reports.length > 64 ||
		![input.campaign, ...input.expected].every(key)
	)
		throw new Error("Invalid owner, revision or campaign selection.");
	const campaign = {
		campaign: input.campaign,
		repository: input.repository,
		owner,
		revision: input.revision,
		expected: input.expected,
	};
	const paths = await sourcePaths(root, new AbortController().signal);
	const known = new Set(paths);
	const parts: Measurement[] = [];
	let remaining = maxReportBytes;
	let sourceBytes = 256 * 1024 * 1024;
	const packages = new Map<string, Set<string>>();
	for (const { origin, file, languages, sources, sourceRoot } of input.reports) {
		if (
			![origin.provider, origin.version, origin.platform].every(key) ||
			!Array.isArray(languages) ||
			!languages.length ||
			!languages.every(key)
		)
			throw new Error("Missing provider provenance.");
		if (
			typeof origin.packageRoot !== "string" ||
			!origin.packageRoot ||
			(sourceRoot !== undefined && typeof sourceRoot !== "string")
		)
			throw new Error("Invalid package or source root.");
		const pkg = await projectContext(core, origin.packageRoot);
		if (pkg.project !== owner || !origin.packageRoot) throw new Error("Owner changed.");
		const supported = packages.get(origin.packageRoot) ?? new Set<string>();
		for (const lang of languages) supported.add(lang);
		packages.set(origin.packageRoot, supported);
		const report = await read(file, remaining);
		remaining -= Buffer.byteLength(report);
		if (sha256(report) !== origin.digest) throw new Error("Report digest mismatch.");
		const files: Measurement["files"] = [];
		const {
			format,
			reportVersion,
			files: records,
		} = parseCoverage(origin.format === undefined ? "auto" : origin.format, report, budget);
		if (
			(origin.reportVersion !== undefined && origin.reportVersion !== reportVersion) ||
			(origin.modelVersion !== undefined && origin.modelVersion !== modelVersion)
		)
			throw new Error("Conflicting coverage contract version.");
		object(sources);
		if (Object.keys(sources).length !== records.length) throw new Error("Expected one mapping per reported source.");
		for (const record of records) {
			const map = Object.hasOwn(sources, record.path) ? sources[record.path] : undefined;
			if (!map) throw new Error("Missing source mapping.");
			const relativePath = local(map.path);
			const path = origin.packageRoot === "." ? relativePath : origin.packageRoot + "/" + relativePath;
			const identity = source(pkg.root, relativePath);
			if (identity !== relativePath || !known.has(path)) throw new Error("Untracked or aliased source.");
			const native = record.path.replaceAll("\\", "/");
			if (native.split("/").includes("..")) throw new Error("Unsafe source path.");
			const prefix = sourceRoot === undefined ? "" : sourceRoot.replaceAll("\\", "/").replace(/\/+$/, "") + "/";
			if (prefix && (!win32.isAbsolute(prefix) || prefix.split("/").includes("..")))
				throw new Error("Expected absolute source root.");
			if (!map.lineMap && native !== prefix + relativePath) throw new Error("Require explicit source map.");
			const code = await read(path, Math.min(sourceBytes, 16 * 1024 * 1024));
			sourceBytes -= Buffer.byteLength(code);
			if (sha256(code) !== map.sha256) throw new Error("Source digest mismatch.");
			const mapped = remap(record, map);
			validateLocations(mapped, code);
			files.push({ ...mapped, path, content: map.sha256 });
		}
		const {
			provider,
			platform,
			version,
			revision,
			owner: sourceOwner,
			repository,
			scope,
			campaign: sourceCampaign,
			packageRoot,
			digest,
		} = origin;
		parts.push({
			origin: {
				provider,
				platform,
				version,
				revision,
				owner: sourceOwner,
				repository,
				scope,
				campaign: sourceCampaign,
				format,
				reportVersion,
				modelVersion,
				packageRoot,
				digest,
			},
			files,
		});
	}
	const { files, excluded, language } = sourceInventory(paths, [], project.policy);
	const eligible = (path: string, pkg: string) => pkg === "." || path.startsWith(pkg + "/");
	for (const file of files)
		file.supported = [...packages].some(
			([pkg, langs]) => eligible(file.path, pkg) && langs.has(language.get(file.path) ?? ""),
		);
	for (const [i, part] of parts.entries()) {
		const provider = input.reports[i];
		for (const f of part.files)
			if (!provider?.languages.includes(language.get(f.path) ?? ""))
				throw new Error("Excluded or unsupported reported source.");
	}
	const result = aggregateCoverage(campaign, files, parts);
	const patch = base ? await patchCoverage(root, base, before.head, result, new AbortController().signal) : undefined;
	if (JSON.stringify(before) !== JSON.stringify(await revision(root)) || (await projectContext(core)).project !== owner)
		throw new Error("Coverage checkout changed.");
	return { ...result, excluded, patch, reusable: false };
}
function key(value: string) {
	return typeof value === "string" && /^[a-z0-9][a-z0-9_+#.-]{0,127}$/i.test(value);
}
