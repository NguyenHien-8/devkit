import { randomUUID } from "node:crypto";
import { link, lstat, mkdir, open, readFile, realpath, rename, stat, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertActiveLocksHeld } from "../../../shared/file-lock.ts";
import { moveWithoutReplacing } from "../../features/tasks/domain/archived-task-move.ts";
import { assertRevision, getRevision, RecordChangedError } from "../../shared/revision.ts";
import { replaceRecordFile } from "./replace-record.ts";

type RecordSource = { path: string; record: string } & ({ revision: string; stripBom?: boolean } | { bytes: Buffer });

// Transitions can supply content without an original path. They must still claim a new file.
export function recordSource(
	path: string | undefined,
	content: string | undefined,
	kind: "Task" | "Draft" | "Decision" | "Document" | "Milestone",
	id: string,
	revision?: string,
): RecordSource | undefined {
	if (!path || content === undefined) return;
	return {
		path,
		record: `${kind} ${id}`,
		revision: revision ?? getRevision(content),
		stripBom: kind === "Task" || kind === "Draft" || kind === "Milestone",
	};
}

/**
 * The failure a save reports when the file it would write is taken by another file. The message
 * speaks only about that file: a command that saves several records may have saved others before
 * this save was refused.
 */
function pathTakenError(path: string): Error {
	return new Error(
		`Cannot write ${path}: another file already exists at that path and was left unchanged. Move or rename the existing file, then try again.`,
	);
}

// Compare directory entries without following a replacement link.
function identity(file: { dev: bigint; ino: bigint }) {
	return `${file.dev}:${file.ino}`;
}
async function entryIdentity(filePath: string) {
	try {
		return identity(await lstat(filePath, { bigint: true }));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}

/**
 * Whether `path` holds a file other than the one at `ownPath`. Two different paths can name one
 * file, for example when they differ only in letter case on a case-insensitive file system, so
 * the files are compared by identity and not by name. Links are compared as links, not followed.
 */
async function targetStatus(path: string, ownPath: string): Promise<"free" | "own" | "taken"> {
	const [taken, own] = await Promise.all([entryIdentity(path), entryIdentity(ownPath)]);
	if (!taken) return "free";
	return taken === own ? "own" : "taken";
}

interface WriteContext {
	checkoutGuard(): Promise<() => Promise<void>>;
	withRecordMove<T>(move: () => Promise<T>): Promise<T>;
}
// The temporary name is never Markdown. A reader with an open descriptor can finish
// reading the previous version even after the new directory entry is installed.
export async function writeRecordFile(
	storage: WriteContext,
	targetPath: string,
	content: string,
	previous?: RecordSource,
	validatePublication?: (replacementPin?: string) => void,
): Promise<string | undefined> {
	const loadedFromPath = previous?.path;
	const verifyCheckout = await storage.checkoutGuard();
	await ensureDirectoryExists(dirname(targetPath));
	validatePublication?.();
	const source = loadedFromPath && (await realpath(loadedFromPath));
	const temp = join(dirname(source || targetPath), `.devkit-${randomUUID()}.tmp`);
	const file = await open(temp, "wx");
	let staged: string | undefined;
	try {
		try {
			staged = identity(await file.stat({ bigint: true }));
			if (source) await file.chmod((await stat(source)).mode & 0o777);
			await file.writeFile(content);
		} finally {
			await file.close();
		}
		const verifyStaging = async (replacementPin?: string) => {
			await verifyCheckout();
			validatePublication?.(replacementPin);
			if ((await entryIdentity(temp)) !== staged) throw new Error("Staging file changed before publication.");
			assertActiveLocksHeld();
		};
		if (!previous || !loadedFromPath || !source) {
			await verifyStaging();
			// Claim a new name only after writing every byte. Never overwrite an existing file.
			await link(temp, targetPath);
			return;
		}
		// Check the version used to prepare the edit, even if Windows captured newer metadata.
		const verifyCurrent = async (path: string, replacementPin?: string) => {
			await verifyStaging(replacementPin);
			if ("bytes" in previous) {
				if (!(await readFile(path)).equals(previous.bytes)) throw new RecordChangedError(previous.record);
				return;
			}
			// Task, draft and milestone readers use Bun.file().text(), which strips a UTF-8 BOM.
			const text = previous.stripBom ? await Bun.file(path).text() : await readFile(path, "utf8");
			assertRevision(previous.record, getRevision(text), previous.revision);
		};
		if (loadedFromPath === targetPath) {
			await replaceRecordFile(temp, source, (pin) => verifyCurrent(source, pin));
			return;
		}
		await storage.withRecordMove(async () => {
			const status = await targetStatus(targetPath, loadedFromPath);
			if (status === "taken") throw pathTakenError(targetPath);
			await verifyCurrent(loadedFromPath);
			// A case-only rename can already point at the source on this filesystem.
			if (status === "own") {
				await rename(loadedFromPath, targetPath);
			} else {
				await moveWithoutReplacing(loadedFromPath, targetPath);
			}
			const entry = await entryIdentity(targetPath);
			if (!entry) throw new Error("Moved record disappeared. Inspect the record names before retrying.");
			try {
				const moved = await realpath(targetPath);
				// Keep the move lock through the same guarded publication as an in-place edit.
				await replaceRecordFile(temp, moved, async (pin) => {
					await verifyCurrent(moved, pin);
					if ((await entryIdentity(targetPath)) !== entry) throw new RecordChangedError(previous.record);
				});
			} catch (error) {
				// An editor may have replaced the moved name during a blocked save.
				if ((await entryIdentity(targetPath)) !== entry)
					throw new Error("Moved record changed. Inspect both record names before retrying.", { cause: error });
				try {
					if (status === "own") await rename(targetPath, loadedFromPath);
					else await moveWithoutReplacing(targetPath, loadedFromPath);
				} catch (rollback) {
					throw new AggregateError(
						[error, rollback],
						"Could not restore the original record name. Inspect both names before retrying.",
					);
				}
				throw error;
			}
		});
		return loadedFromPath;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "EEXIST") throw pathTakenError(targetPath);
		throw error;
	} finally {
		if (staged && (await entryIdentity(temp)) === staged)
			await unlink(temp).catch((error) => {
				if (error.code !== "ENOENT") throw error;
			});
	}
}

export async function ensureDirectoryExists(dirPath: string): Promise<void> {
	try {
		await mkdir(dirPath, { recursive: true });
	} catch (_error) {
		// Directory creation failed, ignore
	}
}
