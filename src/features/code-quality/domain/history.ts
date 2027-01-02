import { createHash } from "node:crypto";
import { modelVersion, readers } from "./coverage-readers.ts";
import { inventoryVersion } from "./inventory.ts";

export const digestPattern = /^[a-f0-9]{64}$/;
export const snapshotPrefix = "coverage:v1:";
export const historyLimit = 512 * 1024 * 1024;
export const maxEntries = 8192;
export const maxManifest = 64 * 1024;
export const maxObject = 64 * 1024 * 1024;
export const maxIndex = 16 * 1024 * 1024;

export type BlobRef = { digest: string; bytes: number };
export type Snapshot = {
	schemaVersion: 1;
	owner: string;
	execution: string;
	created: string;
	campaign: string;
	repositories: string[];
	revisions: string[];
	scopes: string[];
	providers: string[];
	profile?: string;
	branch?: string;
	testReference?: string;
	packageRoot?: string;
	managed?: boolean;
	evidence?: string;
	trust: "imported" | "verified-run" | "unverified" | "rollup";
	status: string;
	reusable: false;
	modelVersion: number;
	inventoryVersion: number;
	normalized: BlobRef;
	reports: Array<{ scope: string; format: string; digest: string; artifact?: BlobRef }>;
};
export type Entry = { id: string; manifest: Snapshot };
export function snapshotId(body: Snapshot) {
	return snapshotPrefix + createHash("sha256").update(JSON.stringify(body)).digest("hex");
}
export function filename(id: string) {
	if (typeof id !== "string" || !id.startsWith(snapshotPrefix) || !digestPattern.test(id.slice(snapshotPrefix.length)))
		throw new Error("Invalid coverage snapshot reference.");
	return id.slice(snapshotPrefix.length);
}
export function objects(body: Snapshot) {
	return [body.normalized, ...body.reports.flatMap((r) => (r.artifact ? [r.artifact] : []))];
}
function labels(items: string[], pattern: RegExp) {
	return Array.isArray(items) && items.length <= 64 && items.every((x) => typeof x === "string" && pattern.test(x));
}
export function validate(owner: string, { id, manifest: m }: Entry) {
	const label = /^[\w.+:#@/-]{1,256}$/;
	if (
		!m ||
		m.owner !== owner ||
		m.schemaVersion !== 1 ||
		m.modelVersion !== modelVersion ||
		m.inventoryVersion !== inventoryVersion ||
		m.reusable !== false ||
		(m.testReference !== undefined && !/^quality:v1:[a-f0-9]{64}$/.test(m.testReference)) ||
		[m.branch, m.packageRoot].some(
			(v) => v !== undefined && (typeof v !== "string" || !v.length || v.length > 256 || /\p{Cc}/u.test(v)),
		) ||
		(m.managed !== undefined && typeof m.managed !== "boolean") ||
		(m.managed && (!m.profile || !m.evidence || m.trust !== "verified-run")) ||
		!["complete", "partial", "invalid"].includes(m.status) ||
		(m.trust === "rollup" ? m.reports?.length !== 0 : m.repositories?.length !== 1) ||
		(m.trust === "verified-run" ? !m.evidence : m.evidence !== undefined) ||
		m.repositories?.length !== m.revisions?.length ||
		typeof m.created !== "string" ||
		new Date(m.created).toISOString() !== m.created ||
		!labels([m.execution, m.campaign, m.status, ...(m.profile === undefined ? [] : [m.profile])], label) ||
		!["imported", "verified-run", "unverified", "rollup"].includes(m.trust) ||
		(m.evidence !== undefined && !/^quality:v1:[a-f0-9]{64}$/.test(m.evidence)) ||
		!labels(m.repositories, digestPattern) ||
		!labels(m.revisions, /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/) ||
		!labels(m.scopes, label) ||
		!labels(m.providers, label) ||
		!Array.isArray(m.reports) ||
		m.reports.length > 64 ||
		m.reports.some(
			(r) =>
				!r ||
				!m.scopes.includes(r.scope) ||
				!Object.hasOwn(readers, r.format) ||
				!digestPattern.test(r.digest) ||
				(r.artifact && r.digest !== r.artifact.digest),
		) ||
		objects(m).some(
			(o) =>
				!o ||
				typeof o.digest !== "string" ||
				!digestPattern.test(o.digest) ||
				!Number.isSafeInteger(o.bytes) ||
				o.bytes < 1 ||
				o.bytes > maxObject,
		) ||
		snapshotId(m) !== id
	)
		throw new Error("Invalid coverage snapshot, owner, schema or integrity.");
}

export type Retention = { maxCount?: number; maxDays?: number; maxBytes?: number };
export function retentionPlan(
	entries: Entry[],
	sizes: Map<string, number>,
	pinned: Set<string>,
	rules: Retention,
	now: number,
) {
	const { maxCount = Number.MAX_SAFE_INTEGER, maxDays, maxBytes = historyLimit } = rules;
	for (const n of [maxCount, maxDays ?? 0, maxBytes])
		if (!Number.isSafeInteger(n) || n < 0) throw new Error("Use nonnegative retention limits.");
	if (maxBytes > historyLimit) throw new Error("Budget exceeds owner limit.");
	const bytes = [...sizes.values()].reduce((a, b) => a + b, 0);
	const keep = new Set<string>();
	const protectedIds: string[] = [];
	let retained = 0;
	let count = 0;
	const add = (entry: Entry, protectedByReference: boolean) => {
		const names = [filename(entry.id) + ".json", ...objects(entry.manifest).map((o) => o.digest + ".blob")];
		const extra = [...new Set(names)].reduce((n, f) => n + (keep.has(f) ? 0 : (sizes.get(f) ?? 0)), 0);
		if (
			!protectedByReference &&
			(count >= maxCount ||
				retained + extra > maxBytes ||
				(maxDays !== undefined && now - Date.parse(entry.manifest.created) >= maxDays * 86400000))
		)
			return;
		if (protectedByReference) protectedIds.push(entry.id);
		count++;
		retained += extra;
		for (const name of names) keep.add(name);
	};
	const protectedEntry = (e: Entry) => pinned.has(e.id) || !!e.manifest.managed;
	for (const entry of entries) if (protectedEntry(entry)) add(entry, true);
	if (retained > maxBytes || count > maxCount) throw new Error("Retention limit would remove protected coverage.");
	for (const entry of entries) if (!protectedEntry(entry)) add(entry, false);
	const remove = entries.filter((e) => !keep.has(filename(e.id) + ".json")).map((e) => e.id);
	const artifacts = [...sizes.keys()].filter((f) => !keep.has(f) && !f.endsWith(".json")).sort();
	return { bytes, protected: protectedIds, remove, artifacts, reclaimableBytes: bytes - retained, retained };
}
