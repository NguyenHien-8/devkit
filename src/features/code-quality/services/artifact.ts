import { createHash } from "node:crypto";
import { lstat, open, realpath } from "node:fs/promises";
import { relative } from "node:path";
import { maxReportBytes } from "../domain/coverage-readers.ts";
import type { OutputBudget } from "./execute.ts";
export const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
export async function artifact(path: string, max = maxReportBytes, budget?: OutputBudget) {
	const stat = await lstat(path);
	if (budget && stat.size > budget.remaining) {
		budget.exceeded = true;
		throw new Error("Report exceeds budget.");
	}
	if (stat.size > max || !stat.isFile() || stat.nlink !== 1 || relative(path, await realpath(path)))
		throw new Error("Unsafe or oversized coverage artifact.");
	const handle = await open(path, "r");
	try {
		const current = await handle.stat();
		if (current.ino !== stat.ino || current.dev !== stat.dev || current.size !== stat.size)
			throw new Error("Changed artifact.");
		const bytes = Buffer.alloc(stat.size);
		let read = 0;
		while (read < bytes.length) {
			const { bytesRead } = await handle.read(bytes, read, bytes.length - read, read);
			if (!bytesRead) throw new Error("Truncated coverage artifact.");
			read += bytesRead;
		}
		if ((await handle.stat()).size !== stat.size) throw new Error("Changed artifact.");
		if (budget) budget.remaining -= bytes.length;
		return new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(bytes);
	} finally {
		await handle.close();
	}
}
