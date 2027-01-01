import { createHash } from "node:crypto";
import { parseCoverage, reportBudget } from "../domain/coverage-readers.ts";
import { artifactChunks, decodeArtifact } from "./artifact.ts";

// Qualification loads many temporary copies of the same bundled compiler.
// Bound a single record in memory, validating every copy before discarding it.
export async function* streamLcov(path: string, digest: string) {
	const decoder = new TextDecoder("utf8", { fatal: true });
	const hash = createHash("sha256");
	let pending = "";
	const budget = reportBudget();
	// Streaming qualification permits 512 MiB across isolated package copies.
	// Bound total work proportionally while retaining the per-record limit.
	budget.units *= 8;
	const seen = new Set<string>();
	const chunk = 1024 * 1024;
	function parse(record: string) {
		const [file] = parseCoverage("lcov", record, budget).files;
		if (!file || seen.has(file.path) || seen.size >= 50000) throw new Error("Duplicate or invalid LCOV stream.");
		seen.add(file.path);
		return file;
	}
	for await (const buffer of artifactChunks(path, 512 * 1024 * 1024)) {
		hash.update(buffer);
		pending += decodeArtifact(decoder, buffer);
		const separator = /^end_of_record\r?\n/gm;
		let start = 0;
		for (const match of pending.matchAll(separator)) {
			const end = match.index + match[0].length;
			yield parse(pending.slice(start, end));
			start = end;
		}
		pending = pending.slice(start);
		if (pending.length > 16 * chunk) throw new Error("Oversized LCOV record.");
	}
	pending += decodeArtifact(decoder);
	if (pending.trim()) yield parse(pending);
	if (!seen.size || hash.digest("hex") !== digest) throw new Error("LCOV stream digest mismatch.");
}
