import { randomUUID } from "node:crypto";
import { lstatSync, opendirSync, readFileSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import {
	directory,
	directoryIdentity,
	externalWorkspace,
	scopeWorkspace,
	sourceBinding,
} from "../../../../shared/external-storage.ts";
import { assertActiveLocksHeld, withFileLock } from "../../../../shared/file-lock.ts";
import type { Core } from "../../../app/devkit.ts";
import { assertActiveDataRoot } from "../../../infrastructure/storage/find-devkit-root.ts";
import { privateDirectory } from "../../../infrastructure/storage/private-files.ts";
import { pinOwner, registry, scopeIdentity, withScopeLocks } from "../../../infrastructure/storage/scope-registry.ts";
import { atomicFile } from "../../../infrastructure/storage/storage-transfer.ts";
import {
	type BlobRef,
	type Entry,
	filename,
	historyLimit,
	maxEntries,
	maxIndex,
	maxManifest,
	maxObject,
	objects,
	type Retention,
	retentionPlan,
	type Snapshot,
	snapshotId,
	snapshotPrefix,
	validate,
} from "../domain/history.ts";
import { validateRun } from "../domain/test-results.ts";
import { artifact, sha256 } from "./artifact.ts";
import { evidenceStore, hashQuality, qualityBase } from "./evidence-store.ts";
import { projectContext } from "./project.ts";

const cache = new Map<string, { payload: ReturnType<typeof decode>; size: number }>();
const info = (file: string) => lstatSync(file, { throwIfNoEntry: false });
function decode(body: Snapshot, text: string, collection: string) {
	const value = JSON.parse(text);
	const invalid = () => {
		throw new Error("Coverage model, provenance or owner mismatch.");
	};
	if (
		value?.schemaVersion !== 1 ||
		value.modelVersion !== body.modelVersion ||
		value.owner !== body.owner ||
		value.kind !== body.trust ||
		value.status !== body.status
	)
		invalid();
	if (collection === "tests") {
		const run = validateRun(value.run);
		if (
			body.trust !== "unverified" ||
			body.campaign !== "tests" ||
			run.revision !== body.revisions[0] ||
			run.provider !== body.providers[0] ||
			run.profile !== body.profile ||
			run.branch !== body.branch ||
			run.packageRoot !== body.packageRoot ||
			(body.testReference !== undefined && run.evidence !== body.testReference) ||
			run.complete !== (body.status === "complete")
		)
			invalid();
		return value;
	}
	if (body.trust === "rollup") {
		if (
			value.verified !== false ||
			!Array.isArray(value.partitions) ||
			value.partitions.length !== body.repositories.length
		)
			invalid();
		for (const [i, p] of value.partitions.entries())
			if (p.repository !== body.repositories[i] || p.revision !== body.revisions[i]) invalid();
		return value;
	}
	const report = value.report;
	if (
		report?.schemaVersion !== 1 ||
		report.modelVersion !== body.modelVersion ||
		report.campaign?.campaign !== body.campaign ||
		report.campaign.repository !== body.repositories[0] ||
		report.campaign.revision !== body.revisions[0] ||
		report.status !== body.status ||
		hashQuality(report.campaign.expected) !== hashQuality(body.scopes) ||
		!Array.isArray(report.provenance) ||
		report.provenance.length !== body.reports.length ||
		!Array.isArray(report.units) ||
		!Array.isArray(report.identity) ||
		!report.totals ||
		hashQuality(report.identity) !== value.inventory ||
		value.verification?.verified !== (body.trust === "verified-run")
	)
		invalid();
	for (const [i, p] of report.provenance.entries()) {
		const ref = body.reports[i];
		if (
			!ref ||
			p.format !== ref.format ||
			p.digest !== ref.digest ||
			p.scope !== ref.scope ||
			!body.providers.includes(p.provider) ||
			p.repository !== report.campaign.repository ||
			p.owner !== report.campaign.owner ||
			p.revision !== report.campaign.revision ||
			p.campaign !== body.campaign
		)
			invalid();
	}
	return value;
}
function size(path: string) {
	const stat = info(path);
	if (!stat?.isFile() || stat.nlink !== 1 || stat.isSymbolicLink()) throw new Error("Missing or unsafe coverage file.");
	return stat.size;
}
function newest(a: Entry, b: Entry) {
	return a.manifest.created === b.manifest.created
		? a.id < b.id
			? -1
			: 1
		: a.manifest.created > b.manifest.created
			? -1
			: 1;
}
export type Query = {
	since?: number;
	packageRoot?: string;
	startAt?: string;
	branch?: string;
	before?: string;
	campaign?: string;
	repository?: string;
	revision?: string;
	provider?: string;
	scope?: string;
	profile?: string;
	evidence?: string;
	limit?: number;
	offset?: number;
};
export async function coverageStore(
	core: Core,
	signal = new AbortController().signal,
	collection: "coverage" | "tests" = "coverage",
) {
	const data = directory(core.fs.rootDir);
	const central = externalWorkspace(data);
	const pin = pinOwner(data, central);
	const reg = pin && registry(pin.root);
	const source = sourceBinding(data)?.source ?? (central || scopeWorkspace(data) ? null : data);
	const local = hashQuality([data, scopeIdentity(data)]);
	const owner = pin && reg?.id ? hashQuality(["workspace", reg.id, pin.id]) : local;
	const base = qualityBase(data, source, !!pin);
	const parent = directoryIdentity(dirname(base));
	const folder = join(base, collection + "-" + owner);
	const index = join(folder, "index.json");
	const path = (name: string) => join(folder, name);
	let identity: string | undefined;
	function ensure(create = false) {
		signal.throwIfAborted();
		pin?.check();
		if (directoryIdentity(dirname(base)) !== parent || hashQuality([data, scopeIdentity(data)]) !== local)
			throw new Error("Coverage owner changed.");
		if (!privateDirectory(base, create) || !privateDirectory(folder, create)) {
			if (identity) throw new Error("Coverage folder disappeared.");
			return false;
		}
		const current = directoryIdentity(folder);
		identity ??= current;
		if (identity !== current) throw new Error("Coverage folder changed.");
		return true;
	}
	await assertActiveDataRoot(data);
	if (!(await core.fs.loadConfig({ useCache: false }))) throw new Error("Select a configured owner.");
	ensure();
	function guard() {
		ensure();
		assertActiveLocksHeld();
	}
	async function write<T>(operation: () => Promise<T>) {
		const locked = async () => {
			ensure(true);
			return withFileLock(path("publish.lock"), { retries: 100, signal }, async () => {
				guard();
				const result = await operation();
				guard();
				return result;
			});
		};
		return pin ? withScopeLocks(pin.root, [pin.id], locked, signal) : locked();
	}
	// atomicFile creates immutable files with link + unlink. Only finish a
	// crashed unlink under the writer lock with both names and the exact inode.
	function repairPendingLinks() {
		const pairs = new Map<string, string[]>();
		const dir = opendirSync(folder);
		let count = 0;
		try {
			for (let file = dir.readSync(); file; file = dir.readSync()) {
				if (++count > maxEntries + 2) throw new Error("Coverage file limit exceeded.");
				const stat = lstatSync(path(file.name), { bigint: true });
				if (!stat.isFile() || stat.nlink !== 2n) continue;
				const key = stat.dev + ":" + stat.ino;
				const names = pairs.get(key) ?? [];
				names.push(file.name);
				pairs.set(key, names);
			}
		} finally {
			dir.closeSync();
		}
		let remaining = historyLimit;
		for (const names of pairs.values()) {
			const temp = names.find((n) => /^\.pending-[a-f0-9-]{36}$/.test(n));
			const final = names.find((n) => /^[a-f0-9]{64}\.(?:json|blob|pin)$/.test(n));
			if (!temp || !final || names.length !== 2) throw new Error("Unknown hard link in coverage storage.");
			const stat = lstatSync(path(final), { bigint: true });
			remaining -= Number(stat.size);
			if (remaining < 0 || stat.size > BigInt(maxObject) || !stat.isFile() || stat.nlink !== 2n)
				throw new Error("Unsafe pending file.");
			if (final.endsWith(".pin") ? stat.size !== 0n : sha256(readFileSync(path(final))) !== final.slice(0, 64))
				throw new Error("Invalid pending content.");
			guard();
			const pending = lstatSync(path(temp), { bigint: true });
			if (pending.ino !== stat.ino || pending.dev !== stat.dev || pending.nlink !== 2n)
				throw new Error("Unexpected pending link.");
			unlinkSync(path(temp));
		}
	}
	function inventory(listing = false) {
		const sizes = new Map<string, number>();
		const pinned = new Set<string>();
		if (ensure()) {
			const dir = opendirSync(folder);
			try {
				for (let file = dir.readSync(); file; file = dir.readSync()) {
					const name = file.name;
					if (name === "publish.lock") continue;
					if (name === "index.json") {
						size(index);
						continue;
					}
					if (sizes.size + pinned.size >= maxEntries) throw new Error("Coverage file limit exceeded.");
					if (/^[a-f0-9]{64}\.pin$/.test(name)) {
						if (size(path(name)) !== 0) throw new Error("Invalid coverage pin.");
						pinned.add(snapshotPrefix + name.slice(0, 64));
					} else if (/^(?:[a-f0-9]{64}\.(?:blob|json)|\.pending-[a-f0-9-]{36})$/.test(name)) {
						sizes.set(name, listing ? 0 : size(path(name)));
					} else throw new Error("Unexpected coverage storage entry.");
				}
			} finally {
				dir.closeSync();
			}
		}
		return { sizes, pinned };
	}
	async function manifest(id: string) {
		const name = filename(id) + ".json";
		if (!ensure()) throw new Error("Missing coverage history.");
		const raw = await artifact(path(name), maxManifest, undefined, signal);
		const entry: Entry = { id, manifest: JSON.parse(raw) };
		validate(owner, entry);
		if (raw !== JSON.stringify(entry.manifest)) throw new Error("Noncanonical coverage snapshot.");
		ensure();
		return entry;
	}
	async function blob(o: BlobRef) {
		ensure();
		const text = await artifact(path(o.digest + ".blob"), o.bytes, undefined, signal);
		if (Buffer.byteLength(text) !== o.bytes || sha256(text) !== o.digest) throw new Error("Damaged coverage content.");
		return text;
	}
	async function readEntry(entry: Entry, seen = new Set<string>(), useCache = false) {
		const body = entry.manifest;
		const token = hashQuality({ ...body, execution: undefined, created: undefined });
		if (seen.has(token)) return;
		const bytes = await blob(body.normalized);
		const tokenKey = collection + ":" + entry.id;
		const cached = useCache ? cache.get(tokenKey) : undefined;
		const payload = cached?.payload ?? decode(body, bytes, collection);
		if (useCache && !cached && body.normalized.bytes <= 24 * 1024 * 1024) {
			cache.set(tokenKey, { payload, size: body.normalized.bytes });
			while (cache.size > 24 || [...cache.values()].reduce((s, i) => s + i.size, 0) > 48 * 1024 * 1024) {
				const key = cache.keys().next().value;
				if (!key) break;
				cache.delete(key);
			}
		}
		for (const report of body.reports)
			if (report.artifact && !seen.has(report.artifact.digest)) {
				await blob(report.artifact);
				seen.add(report.artifact.digest);
			}
		seen.add(token);
		ensure();
		return { ...entry, payload };
	}
	async function inspect(id: string, budget = Number.POSITIVE_INFINITY, useCache = false) {
		const entry = await manifest(id);
		if (objects(entry.manifest).reduce((n, o) => n + o.bytes, 0) > budget)
			throw Error("History byte budget exceeded. Narrow the query.");
		const result = await readEntry(entry, undefined, useCache);
		if (!result) throw new Error("Missing coverage observation.");
		return result;
	}
	async function exportReport(id: string, scope: string) {
		const { manifest: m } = await inspect(id);
		const report = m.reports.find((r) => r.scope === scope);
		if (!report?.artifact)
			throw new Error("No safe native artifact retained for this scope. Inspect normalized measurements.");
		const text = await blob(report.artifact);
		ensure();
		return text;
	}
	const indexText = (rows: Entry[]) => JSON.stringify({ schemaVersion: 1, owner, rows });
	async function catalog(sizes: Map<string, number>, fresh = false) {
		const names = [...sizes.keys()].filter((f) => f.endsWith(".json"));
		if (names.reduce((n, f) => n + (sizes.get(f) ?? 0) + 128, 0) > maxIndex)
			throw new Error("Coverage index limit exceeded.");
		if (!fresh && info(index)) {
			try {
				const parsed = JSON.parse(await artifact(index, maxIndex, undefined, signal));
				const ids = new Set(names);
				if (
					parsed.schemaVersion === 1 &&
					parsed.owner === owner &&
					Array.isArray(parsed.rows) &&
					parsed.rows.length === names.length
				) {
					for (const row of parsed.rows) {
						validate(owner, row);
						if (!ids.delete(filename(row.id) + ".json")) throw new Error("Invalid index.");
					}
					return { entries: (parsed.rows as Entry[]).sort(newest), indexed: true };
				}
			} catch {
				signal.throwIfAborted();
			}
		}
		const entries: Entry[] = [];
		let remaining = maxIndex;
		for (const name of names) {
			remaining -= (sizes.get(name) || size(path(name))) + 128;
			if (remaining < 0) throw new Error("Coverage index limit exceeded.");
			entries.push(await manifest(snapshotPrefix + name.slice(0, 64)));
		}
		return { entries: entries.sort(newest), indexed: false };
	}
	async function list(q: Query = {}) {
		const { limit = 25, offset = 0 } = q;
		if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0)
			throw new Error("Invalid coverage page.");
		const { sizes, pinned } = inventory(true);
		const { entries, indexed } = await catalog(sizes);
		let linked: string | undefined;
		if (q.evidence) {
			if (!/^quality:v1:[a-f0-9]{64}$/.test(q.evidence)) throw new Error("Invalid evidence reference.");
			if (collection === "coverage" && source && !entries.some((e) => e.manifest.evidence === q.evidence)) {
				linked = evidenceStore(await projectContext(core)).read(q.evidence).snapshot;
			}
		}
		const anchor = q.before ? entries.findIndex((e) => e.id === q.before) : -1;
		if (q.before && anchor < 0) throw Error("Missing coverage history anchor.");
		const rows = entries.filter(
			({ id, manifest: m }, index) =>
				index > anchor &&
				(q.since === undefined || Date.parse(m.created) >= q.since) &&
				(q.packageRoot === undefined || m.packageRoot === q.packageRoot) &&
				(q.branch === undefined || q.branch === m.branch) &&
				(q.campaign === undefined || q.campaign === m.campaign) &&
				(q.profile === undefined || q.profile === m.profile) &&
				(q.evidence === undefined ||
					q.evidence === m.evidence ||
					(collection === "tests" && q.evidence === m.testReference) ||
					id === linked) &&
				(q.scope === undefined || m.scopes.includes(q.scope)) &&
				(q.provider === undefined || m.providers.includes(q.provider)) &&
				(q.repository === undefined || m.repositories.includes(q.repository)) &&
				(q.revision === undefined || m.revisions.includes(q.revision)),
		);
		const results = [];
		const first = q.startAt ? rows.findIndex((e) => e.id === q.startAt) : offset;
		if (first < 0) throw Error("Observation outside selection.");
		for (const row of rows.slice(first, first + limit)) {
			const checked = await manifest(row.id);
			results.push({ ...checked, pinned: pinned.has(row.id) });
		}
		ensure();
		return { owner, indexed, total: rows.length, results };
	}
	async function put(o: BlobRef, content: string) {
		guard();
		const location = path(o.digest + ".blob");
		if (!info(location)) await atomicFile(location, content, "create", true);
		await blob(o);
	}
	// A pass can finish long before its campaign. Capture its validated bytes
	// before temporary cleanup. No reference is visible until publish commits.
	async function stage(text: string) {
		const ref = { digest: sha256(text), bytes: Buffer.byteLength(text) };
		if (!ref.bytes || ref.bytes > maxObject) throw new Error("Coverage report size limit.");
		return write(async () => {
			if (!info(path(ref.digest + ".blob"))) {
				const { sizes, pinned } = inventory();
				if (
					sizes.size + pinned.size + 1 >= maxEntries ||
					[...sizes.values()].reduce((a, b) => a + b, ref.bytes) > historyLimit
				)
					throw new Error("Coverage store full. Preview cleanup.");
			}
			await put(ref, text);
		});
	}
	async function publish(
		input: Omit<Snapshot, "owner" | "schemaVersion" | "execution" | "created" | "normalized" | "reusable">,
		payload: object,
		raw: Map<string, string>,
	) {
		const text = JSON.stringify({
			schemaVersion: 1,
			modelVersion: input.modelVersion,
			owner,
			kind: input.trust,
			status: input.status,
			...payload,
		});
		const normalized = { digest: sha256(text), bytes: Buffer.byteLength(text) };
		const files = new Map(raw);
		files.set(normalized.digest, text);
		const body: Snapshot = {
			...input,
			normalized,
			owner,
			schemaVersion: 1,
			execution: randomUUID(),
			created: new Date().toISOString(),
			reusable: false,
		};
		const id = snapshotId(body);
		const entry = { id, manifest: body };
		validate(owner, entry);
		decode(body, text, collection);
		const main = JSON.stringify(body);
		if (Buffer.byteLength(main) > maxManifest) throw new Error("Coverage manifest too large.");
		return write(async () => {
			const { sizes, pinned } = inventory();
			const { entries } = await catalog(sizes);
			const next = indexText([entry, ...entries]);
			const refs = new Map(objects(body).map((o) => [o.digest, o]));
			let total = [...sizes.values()].reduce((n, v) => n + v, Buffer.byteLength(main));
			let count = sizes.size + pinned.size + 1;
			for (const [digest, o] of refs) {
				const content = files.get(digest);
				if (!content || sha256(content) !== digest || Buffer.byteLength(content) !== o.bytes)
					throw new Error("Invalid coverage payload.");
				if (!sizes.has(digest + ".blob")) {
					total += o.bytes;
					count++;
				}
			}
			if (total > historyLimit || count >= maxEntries || Buffer.byteLength(next) + entries.length * 128 > maxIndex)
				throw new Error("Coverage store full. Preview cleanup.");
			for (const [digest, o] of refs) await put(o, files.get(digest) ?? "");
			// The manifest is the commit point. A speculative index is ignored unless its exact ID set exists.
			guard();
			await atomicFile(index, next);
			guard();
			await atomicFile(path(filename(id) + ".json"), main, "create", true);
			await manifest(id);
			return id;
		});
	}

	async function audit(deep: boolean) {
		const { sizes, pinned } = inventory();
		const { entries, indexed } = await catalog(sizes, deep);
		const used = new Set<string>();
		const seen = new Set<string>();
		let logical = 0;
		for (const row of entries) {
			if (deep) await readEntry(row, seen);
			for (const o of objects(row.manifest)) {
				const name = o.digest + ".blob";
				if (sizes.get(name) !== o.bytes) throw new Error("Missing or truncated coverage artifact: " + row.id);
				logical += o.bytes;
				used.add(name);
			}
		}
		for (const id of pinned) if (!sizes.has(filename(id) + ".json")) throw new Error("Dangling coverage pin.");
		const orphans = [...sizes.keys()].filter((n) => !n.endsWith(".json") && !used.has(n)).sort();
		const stored = [...used].reduce((n, f) => n + (sizes.get(f) ?? 0), 0);
		ensure();
		return {
			entries,
			sizes,
			pinned,
			summary: {
				owner,
				indexed,
				snapshots: entries.length,
				objects: used.size,
				stored,
				deduplicated: logical - stored,
				bytes: [...sizes.values()].reduce((n, b) => n + b, 0),
				orphans,
			},
		};
	}
	async function verify(rebuild = false) {
		const check = async () => {
			if (rebuild) repairPendingLinks();
			const { entries, summary, sizes } = await audit(true);
			if (rebuild) {
				guard();
				await atomicFile(index, indexText(entries));
			}
			return { ...summary, indexed: rebuild || (await catalog(sizes)).indexed, verified: true };
		};
		return rebuild ? write(check) : check();
	}
	async function usage() {
		return (await audit(false)).summary;
	}
	async function cleanup(rules: Retention, apply = false) {
		const plan = async () => {
			const { entries, sizes, pinned } = await audit(true);
			const result = retentionPlan(entries, sizes, pinned, rules, Date.now());
			if (apply) {
				// Unpublish first. An interruption can leave only unreferenced objects.
				for (const id of result.remove) {
					guard();
					unlinkSync(path(filename(id) + ".json"));
				}
				for (const name of result.artifacts) {
					guard();
					if (size(path(name)) !== sizes.get(name)) throw new Error("Coverage file changed during cleanup.");
					unlinkSync(path(name));
				}
				guard();
				const removed = new Set(result.remove);
				await atomicFile(index, indexText(entries.filter((e) => !removed.has(e.id))));
			}
			return { ...result, applied: apply };
		};
		return apply ? write(plan) : plan();
	}
	async function setPin(id: string, value: boolean) {
		return write(async () => {
			await inspect(id);
			const name = path(filename(id) + ".pin");
			guard();
			if (info(name)) {
				if (size(name) !== 0) throw new Error("Invalid coverage pin.");
				if (!value) unlinkSync(name);
			} else if (value) {
				const { sizes, pinned } = inventory();
				if (sizes.size + pinned.size + 1 >= maxEntries) throw new Error("Coverage file limit exceeded.");
				await atomicFile(name, "", "create", true);
			}
			return { id, pinned: value };
		});
	}
	async function options(repository: string) {
		const { entries } = await catalog(inventory(true).sizes);
		const rows = entries.filter((e) => e.manifest.repositories.includes(repository)).map((e) => e.manifest);
		const unique = (list: (string | undefined)[]) => [...new Set(list.filter((v): v is string => !!v))].slice(0, 100);
		ensure();
		return {
			branches: unique(rows.map((m) => m.branch)),
			revisions: unique(rows.flatMap((m) => m.revisions)),
			providers: unique(rows.flatMap((m) => m.providers)),
			profiles: unique(rows.map((m) => m.profile)),
			packages: unique(rows.map((m) => m.packageRoot)),
		};
	}
	return {
		owner,
		folder,
		metadata: manifest,
		options,
		list,
		inspect,
		exportReport,
		usage,
		verify,
		cleanup,
		setPin,
		stage,
		publish,
	};
}
