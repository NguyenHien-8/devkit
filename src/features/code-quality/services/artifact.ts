import { createHash } from "node:crypto";
import type { BigIntStats } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { relative } from "node:path";
import { maxReportBytes } from "../domain/coverage-readers.ts";
import type { OutputBudget } from "./execute.ts";

export const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

export class ArtifactError extends Error {
	constructor(
		readonly operation: string,
		readonly reason: string,
	) {
		super("Artifact " + operation + " failed (" + reason + ").");
	}
}

export function artifactFailure(operation: string, error: unknown) {
	if (error instanceof ArtifactError) return error;
	switch ((error as NodeJS.ErrnoException)?.code) {
		case "ENOENT":
			return new ArtifactError(operation, "missing");
		case "EPERM":
		case "EACCES":
			return new ArtifactError(operation, "inaccessible");
		case "ELOOP":
			return new ArtifactError(operation, "link");
		case "ENOTDIR":
		case "EINVAL":
		case "ERR_INVALID_ARG_VALUE":
			return new ArtifactError(operation, "invalid-path");
		default:
			return new ArtifactError(operation, "io-error");
	}
}

function stable(a: BigIntStats, b: BigIntStats) {
	if (
		!b.isFile() ||
		b.nlink !== 1n ||
		a.dev !== b.dev ||
		a.ino !== b.ino ||
		a.size !== b.size ||
		a.mtimeNs !== b.mtimeNs ||
		a.ctimeNs !== b.ctimeNs
	)
		throw new ArtifactError("verify", "changed");
}

// Check the name as well as the handle: a rename can leave the handle valid.
export async function* artifactChunks(path: string, max: number, budget?: OutputBudget, signal?: AbortSignal) {
	let operation = "inspect";
	const check = () => {
		if (signal?.aborted)
			throw new ArtifactError("read", signal.reason?.name === "TimeoutError" ? "timeout" : "cancelled");
	};
	try {
		check();
		const stat = await lstat(path, { bigint: true });
		if (stat.isSymbolicLink()) throw new ArtifactError(operation, "link");
		if (!stat.isFile()) throw new ArtifactError(operation, "not-file");
		if (stat.nlink !== 1n) throw new ArtifactError(operation, "hard-link");
		if (relative(path, await realpath(path))) throw new ArtifactError(operation, "noncanonical");
		if (budget && stat.size > budget.remaining) {
			budget.exceeded = true;
			throw new ArtifactError(operation, "combined-limit");
		}
		if (stat.size > max) throw new ArtifactError(operation, "file-limit");
		if (budget) budget.remaining -= Number(stat.size);
		operation = "open";
		const handle = await open(path, "r");
		try {
			stable(stat, await handle.stat({ bigint: true }));
			operation = "read";
			let offset = 0;
			while (offset < Number(stat.size)) {
				check();
				const buffer = Buffer.alloc(Math.min(Number(stat.size) - offset, 1024 * 1024));
				const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
				if (!bytesRead) throw new ArtifactError(operation, "truncated");
				if (
					offset === 0 &&
					bytesRead >= 2 &&
					((buffer[0] === 255 && buffer[1] === 254) || (buffer[0] === 254 && buffer[1] === 255))
				)
					throw new ArtifactError("decode", "unsupported-encoding");
				offset += bytesRead;
				yield buffer.subarray(0, bytesRead);
			}
			check();
			operation = "verify";
			stable(stat, await handle.stat({ bigint: true }));
			stable(stat, await lstat(path, { bigint: true }));
			if (relative(path, await realpath(path))) throw new ArtifactError(operation, "changed");
		} finally {
			await handle.close();
		}
	} catch (error) {
		throw artifactFailure(operation, error);
	}
}

export function decodeArtifact(decoder: TextDecoder, chunk?: Uint8Array) {
	try {
		return decoder.decode(chunk, { stream: chunk !== undefined });
	} catch {
		throw new ArtifactError("decode", "invalid-utf8");
	}
}
export async function artifact(path: string, max = maxReportBytes, budget?: OutputBudget, signal?: AbortSignal) {
	const decoder = new TextDecoder("utf8", { fatal: true, ignoreBOM: true });
	let text = "";
	for await (const chunk of artifactChunks(path, max, budget, signal)) text += decodeArtifact(decoder, chunk);
	return text + decodeArtifact(decoder);
}
