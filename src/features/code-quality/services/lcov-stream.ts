import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import { relative } from "node:path";
import { readCoverage } from "../domain/coverage-readers.ts";

// Qualification loads many temporary copies of the same bundled compiler.
// Bound a single record in memory, validating every copy before discarding it.
export async function* streamLcov(path: string, digest: string) {
	const info = await lstat(path);
	const maximum = 512 * 1024 * 1024;
	if (!info.isFile() || info.nlink !== 1 || relative(path, await realpath(path)) || info.size > maximum)
		throw new Error("Invalid LCOV stream.");
	const decoder = new TextDecoder("utf8", { fatal: true });
	const hash = createHash("sha256");
	let bytes = 0;
	let pending = "";
	const seen = new Set<string>();
	const chunk = 1024 * 1024;
	function parse(record: string) {
		const [file] = readCoverage("lcov", record);
		if (!file || seen.has(file.path) || seen.size >= 50000) throw new Error("Duplicate or invalid LCOV stream.");
		seen.add(file.path);
		return file;
	}
	for await (const buffer of createReadStream(path, { highWaterMark: chunk })) {
		bytes += buffer.length;
		if (bytes > maximum) throw new Error("Oversized LCOV stream.");
		hash.update(buffer);
		pending += decoder.decode(buffer, { stream: true });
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
	pending += decoder.decode();
	if (pending.trim()) yield parse(pending);
	if (!seen.size || bytes !== info.size || hash.digest("hex") !== digest)
		throw new Error("LCOV stream digest mismatch.");
}
