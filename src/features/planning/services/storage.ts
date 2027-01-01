import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { directory } from "../../../../shared/external-storage.ts";
import {
	parseFrontmatter,
	patchFrontmatter,
	stringifyFrontmatter,
} from "../../../infrastructure/markdown/frontmatter.ts";
import type { FileSystem } from "../../../infrastructure/storage/operations.ts";
import { physicalEntries, requirePhysicalFile } from "../../../infrastructure/storage/physical-records.ts";
import { decodeUtf8 } from "../../../infrastructure/storage/utf8.ts";
import { writeRecordFile } from "../../../infrastructure/storage/write-record.ts";
import { getRevision } from "../../../shared/revision.ts";
import {
	type Claim,
	fields,
	optionalText,
	type PlanKind,
	type PlanRecord,
	prefixes,
	textField,
	validPin,
} from "../domain/records.ts";

function readClaims(value: unknown): Claim[] {
	if (value === undefined) return [];
	if (!Array.isArray(value)) throw new Error("Malformed specification claims.");
	return value.map((c) => {
		if (
			!c ||
			typeof c.basis !== "string" ||
			!/^[a-f0-9]{12}$/.test(c.basis) ||
			typeof c.at !== "string" ||
			!Number.isFinite(Date.parse(c.at))
		)
			throw new Error("Malformed verification evidence.");
		return { ...c, basis: c.basis, evidence: textField(c.evidence, "evidence"), at: c.at };
	});
}
function decode(kind: PlanKind, file: string, content: string): PlanRecord {
	const { data, content: body } = parseFrontmatter(content);
	const id = textField(data.id, "id");
	if (
		file !== `${id}.md` ||
		!new RegExp(`^${prefixes[kind]}-[1-9][0-9]*$`).test(id) ||
		!Number.isSafeInteger(Number(id.split("-")[1]))
	)
		throw new Error(`Invalid planning ID or filename: ${file}`);
	const creationKey = textField(data.creation_key, "creation key");
	if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(creationKey) || typeof data.archived !== "boolean")
		throw new Error(`Invalid planning identity or archive state: ${id}`);
	const references: unknown = data.references ?? [];
	if (
		!Array.isArray(references) ||
		new Set(references).size !== references.length ||
		references.some((r) => typeof r !== "string" || !/^\.::(?:doc|decision)-\d+#[a-f0-9]{12}$/.test(r))
	)
		throw new Error(`Invalid planning references: ${id}`);
	const row: PlanRecord = {
		id,
		kind,
		creationKey,
		revision: getRevision(content),
		title: textField(data.title, "title"),
		description: body,
		parent: validPin(data.parent, kind === "roadmap" ? "roadmap" : "milestone"),
		archived: data.archived,
		references,
		claims: readClaims(data.claims),
	};
	if (kind === "roadmap" && (row.parent || row.claims.length || references.length))
		throw new Error("Invalid Roadmap relationships.");
	for (const field of fields[kind]) row[field] = optionalText(data[field], field);
	return row;
}
export async function readPlans(fs: FileSystem, kind: PlanKind) {
	const folder = join(fs.devkitDir, `${kind}s`);
	const names = await physicalEntries(folder);
	const rows: PlanRecord[] = [];
	const keys = new Set<string>();
	for (const name of names.sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
		if (!name.toLowerCase().endsWith(".md")) continue;
		const path = join(folder, name);
		requirePhysicalFile(path);
		const row = decode(kind, name, decodeUtf8(await readFile(path)));
		if (keys.has(row.creationKey)) throw new Error(`Duplicate planning identity: ${row.id}`);
		keys.add(row.creationKey);
		rows.push(row);
	}
	return rows;
}
// Keep header position changes made by patchFrontmatter out of claim comparison.
export async function claimInputs(fs: FileSystem, spec: PlanRecord) {
	const file = join(fs.devkitDir, "specifications", spec.id + ".md");
	requirePhysicalFile(file);
	const now = decodeUtf8(await readFile(file));
	if (getRevision(now) !== spec.revision) throw new Error("Specification changed during assessment.");
	return { file, content: patchFrontmatter(now, { claims: undefined }) };
}
export function allocatePlan(kind: PlanKind, rows: PlanRecord[], title: string): PlanRecord {
	const next = 1 + rows.reduce((max, row) => Math.max(max, Number(row.id.split("-")[1])), 0);
	return {
		kind,
		id: `${prefixes[kind]}-${next}`,
		creationKey: randomUUID(),
		title: textField(title, "title"),
		description: "",
		archived: false,
		revision: "",
		references: [],
		claims: [],
	};
}

// The parent, acceptance history and archive state live in the same CAS publication.
export async function writePlan(fs: FileSystem, row: PlanRecord, signal?: AbortSignal) {
	const folder = join(fs.devkitDir, `${row.kind}s`);
	const path = join(folder, `${row.id}.md`);
	const data: Record<string, unknown> = {
		id: row.id,
		creation_key: row.creationKey,
		title: row.title,
		archived: row.archived,
		parent: row.parent,
	};
	for (const field of fields[row.kind]) data[field] = row[field];
	if (row.kind === "specification") {
		data.references = row.references;
		data.claims = row.claims;
	}
	if (row.revision) requirePhysicalFile(path);
	const previous = row.revision ? decodeUtf8(await readFile(path)) : undefined;
	if (previous !== undefined && getRevision(previous) !== row.revision)
		throw new Error("Planning record changed. Read it again.");
	const content =
		previous && parseFrontmatter(previous).content === row.description
			? patchFrontmatter(previous, data)
			: stringifyFrontmatter(row.description, data, previous);
	const saved = decode(row.kind, `${row.id}.md`, content);
	await publishPlanningRecord(fs, path, row.id, previous, content, signal);
	return { saved, path };
}

export async function publishPlanningRecord(
	fs: FileSystem,
	path: string,
	id: string,
	previous: string | undefined,
	content: string,
	signal?: AbortSignal,
) {
	signal?.throwIfAborted();
	await writeRecordFile(
		fs,
		path,
		content,
		previous === undefined ? undefined : { path, record: id, bytes: Buffer.from(previous) },
		(pin) => {
			signal?.throwIfAborted();
			directory(dirname(path));
			if (previous !== undefined) requirePhysicalFile(path, pin);
		},
	);
}
