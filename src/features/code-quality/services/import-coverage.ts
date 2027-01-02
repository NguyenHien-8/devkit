import { dirname, resolve } from "node:path";
import type { Core } from "../../../app/devkit.ts";
import {
	aggregateCoverage,
	type Campaign,
	type MappingDecision,
	type Measurement,
	type Origin,
} from "../domain/campaign.ts";
import { source } from "../domain/coverage.ts";
import {
	maxReportBytes,
	modelVersion,
	parseCoverage,
	reportBudget,
	type Units,
	validateLocations,
} from "../domain/coverage-readers.ts";
import { packageOf, sourceInventory } from "../domain/inventory.ts";
import { object, parseJson } from "../domain/readers/model.ts";
import { mapLines } from "../domain/source-map.ts";
import { canonicalPath as local, type Prefix, pathResolver } from "../domain/source-path.ts";
import { artifact, sha256 } from "./artifact.ts";
import { hashQuality } from "./evidence-store.ts";
import { patchCoverage } from "./patch.ts";
import { assertOwner, projectContext } from "./project.ts";
import { repositoryIdentity, revision, sourcePaths } from "./scope.ts";
import { saveCampaign } from "./snapshots.ts";

type Mapping = {
	path: string;
	sha256: string;
	lineMap?: Record<string, number>;
	generatedSha256?: string;
	sourceMap?: { file: string; sha256: string; originals: Record<string, string> };
};
type Import = {
	sourceRoot?: string;
	prefixes?: Prefix[];
	origin: Omit<Origin, "format"> & { format?: Origin["format"] | "auto" };
	file: string;
	languages: string[];
	sources: Record<string, Mapping>;
};
type Manifest = Campaign & { schemaVersion: 1; reports: Import[]; packages?: Record<string, string[]> };
function remap(file: Units, mapping: Mapping) {
	const table = mapping.lineMap;
	if (table === undefined) return file;
	object(table);
	if (
		!file.lines.size ||
		file.events?.length ||
		file.excludedLines?.length ||
		file.totals ||
		file.functionTotals?.found ||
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
export async function importCoverage(core: Core, manifest?: string, base?: string, persist?: AbortSignal) {
	const raw = new Map<string, string>();
	const project = await projectContext(core);
	const repository = repositoryIdentity(core, project.root);
	const { root, project: owner } = project;
	const before = await revision(root);
	if (!before?.head || before.hidden || before.submodules) throw new Error("Need an observable Git revision.");
	if (!manifest) return { schemaVersion: 1, owner, repository, revision: before.head, dirty: before.dirty };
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
		(input.repository !== repository && input.repository !== owner) ||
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
		repository,
		owner,
		revision: input.revision,
		expected: input.expected,
	};
	const paths = await sourcePaths(root, new AbortController().signal);
	const known = new Set(paths);
	const { files: inventory, excluded, language, roots } = sourceInventory(paths, [], project.policy);
	const cache = new Map<string, { code: string; digest: string }>();
	const expansion = { segments: 250000 };
	let expandedBytes = 256 * 1024 * 1024;
	async function verified(path: string, expected: string, generated = false) {
		if (!generated && !known.has(path)) throw new Error("Untracked source.");
		let value = cache.get(path);
		if (!value) {
			if (source(root, path) !== path) throw new Error("Unresolved or aliased source.");
			const code = await read(path, Math.min(sourceBytes, 16 * 1024 * 1024));
			sourceBytes -= Buffer.byteLength(code);
			value = { code, digest: sha256(code) };
			cache.set(path, value);
		}
		if (value.digest !== expected) throw new Error("Source digest mismatch.");
		return value.code;
	}
	const parts: Measurement[] = [];
	let remaining = maxReportBytes;
	let sourceBytes = 256 * 1024 * 1024;
	const packages = new Map<string, Set<string>>();
	// Keep expected language support even when a producer failed before reporting.
	if (input.packages !== undefined) {
		object(input.packages);
		const declarations = Object.entries(input.packages);
		if (declarations.length > 64) throw new Error("Too many package declarations.");
		for (const [pkg, langs] of declarations) {
			if (
				!Array.isArray(langs) ||
				!langs.length ||
				!langs.every(key) ||
				(await projectContext(core, pkg)).project !== owner
			)
				throw new Error("Invalid package support.");
			packages.set(pkg, new Set(langs));
			if (pkg !== ".") roots.add(pkg);
		}
	}
	for (const { origin, file, languages, sources, sourceRoot, prefixes } of input.reports) {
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
		if (
			origin.owner !== owner ||
			origin.revision !== before.head ||
			origin.campaign !== campaign.campaign ||
			!campaign.expected.includes(origin.scope)
		)
			throw new Error("Wrong coverage campaign or scope.");
		if (origin.repository !== input.repository) throw new Error("Mismatched campaign repository.");
		const resolvePath = pathResolver(sourceRoot, prefixes);
		const pkg = await projectContext(core, origin.packageRoot);
		const qualified = (name: string) =>
			origin.packageRoot === "." ? local(name) : origin.packageRoot + "/" + local(name);
		if (origin.instrumentation !== undefined) {
			const entries = Object.entries(object(origin.instrumentation));
			if (
				entries.some(
					([metric, value]) =>
						![
							"lines",
							"functions",
							"branches",
							"statements",
							"regions",
							"methods",
							"blocks",
							"segments",
							"arcs",
						].includes(metric) || !key(value),
				)
			)
				throw new Error("Invalid instrumentation identity.");
		}
		if (pkg.project !== owner || !origin.packageRoot) throw new Error("Owner changed.");
		const supported = packages.get(origin.packageRoot) ?? new Set<string>();
		if (input.packages !== undefined && languages.some((lang) => !supported.has(lang)))
			throw new Error("Report outside declared package support.");
		for (const lang of languages) supported.add(lang);
		packages.set(origin.packageRoot, supported);
		const report = await read(file, remaining);
		remaining -= Buffer.byteLength(report);
		if (sha256(report) !== origin.digest) throw new Error("Report digest mismatch.");
		if (persist) raw.set(origin.digest, report);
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
		const mappedFiles = new Map<string, Measurement["files"][number]>();
		const reported = new Set<string>();
		for (const record of records) {
			const map = Object.hasOwn(sources, record.path) ? sources[record.path] : undefined;
			if (!map) throw new Error("Missing source mapping.");
			object(map);
			const decision = resolvePath(record.path);
			if (reported.has(decision.path)) throw new Error("Duplicate reported source alias.");
			reported.add(decision.path);
			const path = qualified(map.path);
			if (!map.lineMap && decision.path !== map.path) throw new Error("Require explicit source map.");
			const proof: MappingDecision = { reported: record.path, prefix: decision.prefix };
			if (map.lineMap) {
				const generated = qualified(decision.path);
				if (path !== generated && (!map.generatedSha256 || language.has(generated)))
					throw new Error("Require a verified generated file for lineMap.");
				const digest = map.generatedSha256 ?? map.sha256;
				validateLocations(record, await verified(generated, digest, true));
				proof.generated = generated;
				proof.digest = digest;
			}
			const sm = map.sourceMap;
			if (sm !== undefined) {
				if (map.lineMap || language.has(path)) throw new Error("Ambiguous generated source.");
				const generated = await verified(path, map.sha256, true);
				validateLocations(record, generated);
				const text = await read(sm.file, Math.min(remaining, 4 * 1024 * 1024));
				remaining -= Buffer.byteLength(text);
				if (sha256(text) !== sm.sha256) throw new Error("Source map digest mismatch.");
				const originals = new Map<string, string>();
				object(sm.originals);
				for (const [name, digest] of Object.entries(sm.originals)) {
					if (!language.has(qualified(name))) throw new Error("Excluded original source.");
					const code = await verified(qualified(name), digest);
					expandedBytes -= code.length;
					if (expandedBytes < 0) throw new Error("Source map input limit.");
					originals.set(name, code);
				}
				for (const mapped of mapLines(record, map.path, generated, text, originals, expansion)) {
					const target = qualified(mapped.path);
					const content = sm.originals[mapped.path];
					if (!content) throw new Error("Missing source digest.");
					const prior = mappedFiles.get(target);
					const mapping = { ...proof, generated: path, digest: map.sha256, mapDigest: sm.sha256 };
					if (prior) {
						prior.mappings?.push(mapping);
						for (const [line, hit] of mapped.lines) prior.lines.set(line, Boolean(hit || prior.lines.get(line)));
					} else mappedFiles.set(target, { ...mapped, path: target, content, mappings: [mapping] });
				}
				continue;
			}
			const code = await verified(path, map.sha256);
			const mapped = remap(record, map);
			validateLocations(mapped, code);
			files.push({
				...mapped,
				path,
				content: map.sha256,
				mappings: [{ ...proof, mapDigest: map.lineMap ? sha256(JSON.stringify(map.lineMap)) : undefined }],
			});
		}
		for (const item of mappedFiles.values()) files.push(item);
		const {
			provider,
			platform,
			version,
			revision,
			owner: sourceOwner,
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
				instrumentation: origin.instrumentation,
				reportVersion,
				modelVersion,
				packageRoot,
				digest,
			},
			files,
		});
	}
	const packageEntries = [...packages];
	for (const file of inventory) {
		file.language = language.get(file.path);
		file.packageRoot = packageOf(file.path, roots);
		file.supported = packageEntries.some(
			([pkg, langs]) => (pkg === "." || file.path.startsWith(pkg + "/")) && langs.has(file.language ?? ""),
		);
	}
	for (const [i, part] of parts.entries()) {
		const provider = input.reports[i];
		for (const f of part.files)
			if (!provider?.languages.includes(language.get(f.path) ?? ""))
				throw new Error("Excluded or unsupported reported source.");
	}
	const result = aggregateCoverage(campaign, inventory, parts);
	const patch = base ? await patchCoverage(root, base, before.head, result, new AbortController().signal) : undefined;
	const after = await projectContext(core);
	if (
		JSON.stringify(before) !== JSON.stringify(await revision(root)) ||
		after.project !== owner ||
		JSON.stringify(after.policy) !== JSON.stringify(project.policy)
	)
		throw new Error("Coverage checkout changed.");
	const snapshot = persist
		? await saveCampaign(
				core,
				result,
				{
					raw,
					excluded,
					patch,
					configuration: hashQuality(input),
					policy: hashQuality(project.policy),
					inputs: hashQuality(before),
				},
				persist,
			)
		: undefined;
	return { ...result, excluded, patch, reusable: false, ...(snapshot && { snapshot }) };
}
function key(value: unknown) {
	return typeof value === "string" && /^[a-z0-9][a-z0-9_+#.-]{0,127}$/i.test(value);
}
