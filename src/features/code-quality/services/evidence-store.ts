import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { directoryIdentity, inside, sourceBinding } from "../../../../shared/external-storage.ts";
import { assertActiveLocksHeld, withFileLock } from "../../../../shared/file-lock.ts";
import { privateDirectory, readPrivateFile } from "../../../infrastructure/storage/private-files.ts";
import { atomicFile } from "../../../infrastructure/storage/storage-transfer.ts";
import { inventoryVersion } from "../domain/inventory.ts";
import { type Observation, sourceKey } from "../domain/policy.ts";
import type { Artifact, ProfileSelection, Project, Selection } from "../domain/provider.ts";
import type { QualityResult } from "./run.ts";
import { qualitySource, type revision } from "./scope.ts";

export const hashQuality = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export type RecordData = Observation & {
	snapshot?: string;
	schemaVersion: 1;
	nativeReference?: string;
	findings: Record<string, number>;
	project: string;
	identity: string;
	request: Selection;
	provider: string;
	version: string | null;
	revision: Awaited<ReturnType<typeof revision>>;
	inputs: string;
	executable: string;
	platform: string;
	portable: boolean;
	limitations: string[];
	selection?: ProfileSelection;
	lineSet?: string;
	passes: { name: string; exitCode: number; status: string; artifacts: Artifact[] }[];
	durationMs: number;
};
// Retain counts without messages, paths, snippets or test names.
export function findingCounts(result: QualityResult) {
	const counts: Record<string, number> = {};
	for (const finding of result.findings) {
		const severity = ["fatal", "error", "warning", "info", "hint"].includes(finding.severity)
			? finding.severity
			: "other";
		counts[severity] = (counts[severity] ?? 0) + 1;
	}
	return counts;
}
export function compact(result: QualityResult, identity: string, request: Selection): RecordData {
	const inventory = result.inventory;
	const metric = inventory?.summaryMetric;
	const native = metric ? inventory?.campaign?.metrics.repository[metric] : undefined;
	const statements = metric === "statements" ? native : undefined;
	if (
		!result.evidence.verified ||
		result.status !== "passed" ||
		!result.provider ||
		!result.evidence.inputs ||
		!result.execution.executable
	)
		throw new Error("Cannot record unverified evidence.");
	return {
		schemaVersion: 1,
		nativeReference: result.evidence.reference,
		project: result.scope.project,
		provider: result.provider,
		identity,
		request,
		revision: result.revision,
		inputs: result.evidence.inputs,
		executable: result.execution.executable,
		platform: process.platform + "-" + process.arch,
		version: result.version,
		passes: result.execution.passes,
		selection: result.scope.selection,
		portable: result.evidence.reusable,
		limitations: result.evidence.limitations,
		status: result.status,
		verified: true,
		summary: result.summary,
		findings: findingCounts(result),
		lines: metric === "lines" ? native?.found : inventory?.totals.lines,
		covered: metric === "lines" ? native?.hit : inventory?.totals.covered,
		coverageRevision: inventory ? (result.revision?.head ?? undefined) : undefined,
		coverage: inventory
			? {
					schemaVersion: 1,
					statements,
					basis: hashQuality([
						inventoryVersion,
						inventory.campaign?.campaign.repository,
						result.scope.packageRoot,
						result.scope.files?.slice().sort(),
						result.scope.selection?.digest,
						result.execution.passes.map((p) => p.name),
						inventory.sources.map((s) => [s.path, s.module, s.status === "unsupported"]),
					]),
					complete:
						inventory.campaign?.status === "complete" &&
						(inventory.campaign.lineExport === "binary-lines-only" || !!native?.found) &&
						!inventory.incompatible.length &&
						inventory.measuredScopes.length === result.execution.passes.length &&
						result.execution.passes.every(
							(p) => p.status === "passed" && p.artifacts.some((a) => a.kind === "lcov" || a.kind === "coverage"),
						),
					eligible: inventory.sources.length - inventory.totals.unsupported,
					unmeasured: inventory.totals.unmeasured,
					unsupported: inventory.totals.unsupported,
					zeroHit: inventory.totals.uncovered,
					modules: inventory.modules,
					scopes: inventory.measuredScopes,
					sources: inventory.sources.filter((s) => "lines" in s).map((s) => sourceKey(s.path)),
				}
			: undefined,
		lineSet:
			inventory?.lcov && hashQuality(inventory.lcov.replace(/^(DA:\d+),\d+$/gm, "$1").replace(/^LH:\d+$/gm, "LH:")),
		durationMs: result.durationMs,
	};
}
export const referenceOf = (body: RecordData) => "quality:v1:" + hashQuality(body);
const validRef = /^quality:v1:[a-f0-9]{64}$/;
export type Receipt = {
	specRevision?: string;
	baseline?: string;
	name: string;
	basis: string;
	profile: string;
	entries: Record<string, string>;
};
export function qualityBase(data: string, source: string | null, external: boolean) {
	const base = external ? join(data, "continuity") : join(homedir(), ".devkit-continuity");
	if ((source && inside(source, base)) || (!external && inside(data, base)))
		throw new Error("Evidence must stay outside source and records.");
	return base;
}
export function evidenceStore(project: Project) {
	const { source, core, project: owner } = project;
	const data = core.fs.rootDir;
	const external = sourceBinding(data);
	const base = qualityBase(data, source, !!external);
	const parent = directoryIdentity(dirname(base));
	const folder = join(base, "quality-" + owner);
	function ensure(create = false) {
		if (directoryIdentity(dirname(base)) !== parent) throw new Error("Evidence storage parent changed.");
		return privateDirectory(base, create) && privateDirectory(folder, create);
	}
	function location(ref: string) {
		if (!validRef.test(ref)) throw new Error("Invalid quality evidence reference.");
		return join(folder, ref.slice(11) + ".json");
	}
	function read(ref: string): RecordData {
		const path = location(ref);
		const raw = ensure() && readPrivateFile(path);
		if (!raw) throw new Error("Missing quality evidence in this owner.");
		const record: RecordData = JSON.parse(raw);
		if (
			record?.schemaVersion !== 1 ||
			!record.verified ||
			record.status !== "passed" ||
			record.project !== owner ||
			referenceOf(record) !== ref
		)
			throw new Error("Quality evidence integrity failure.");
		return record;
	}
	const index = (key: string) => join(folder, hashQuality(key) + ".index");
	function latest(key: string): Receipt | undefined {
		if (!ensure()) return;
		const text = readPrivateFile(index(key));
		if (!text) return;
		const { body, digest } = JSON.parse(text);
		if (
			!body ||
			body.name !== key ||
			!body.entries ||
			typeof body.entries !== "object" ||
			Array.isArray(body.entries) ||
			Object.keys(body.entries).length > 32 ||
			Object.values(body.entries).some((ref) => typeof ref !== "string" || !validRef.test(ref)) ||
			(body.baseline !== undefined && !validRef.test(body.baseline)) ||
			digest !== hashQuality([owner, body])
		)
			throw new Error("Damaged profile receipt.");
		return body;
	}
	async function publish(body: Receipt, records: RecordData[], signal: AbortSignal) {
		ensure(true);
		const pin = directoryIdentity(folder);
		return withFileLock(join(folder, "publish.lock"), { retries: 50, signal }, async () => {
			async function guard() {
				signal.throwIfAborted();
				if (!ensure() || directoryIdentity(folder) !== pin || (await qualitySource(core)).project !== owner)
					throw new Error("Evidence owner changed.");
				assertActiveLocksHeld();
			}
			await guard();
			const count = readdirSync(folder).length;
			if (count + records.length > 4096)
				throw new Error("Private evidence store full. Archive unneeded artifacts explicitly.");
			for (const record of records) {
				const ref = referenceOf(record);
				const path = location(ref);
				const text = JSON.stringify(record);
				if (Buffer.byteLength(text) > 128 * 1024) throw new Error("Evidence selection exceeds private storage limit.");
				const existing = readPrivateFile(path);
				if (existing === undefined) await atomicFile(path, text, "create");
				else if (existing !== text) {
					// A fresh verified observation may restore the exact bytes addressed by this digest.
					await guard();
					await atomicFile(path, text);
				}
				read(ref);
			}
			for (const ref of Object.values(body.entries)) read(ref);
			await guard();
			await atomicFile(index(body.name), JSON.stringify({ body, digest: hashQuality([owner, body]) }));
		});
	}
	return { read, latest, publish, folder };
}
