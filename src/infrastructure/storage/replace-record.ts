import { randomUUID } from "node:crypto";
import { type BigIntStats, linkSync, lstatSync, unlinkSync } from "node:fs";
import { lstat, rename } from "node:fs/promises";
import { basename, dirname, join, toNamespacedPath } from "node:path";

const retryDelays = [10, 25, 50, 100, 200, 400, 800];

function blockedRename(error: unknown) {
	const code = (error as NodeJS.ErrnoException).code;
	return code === "EPERM" || code === "EACCES" || code === "EBUSY";
}

function version(file: BigIntStats) {
	if (!file.isFile() || !(file.mode & 0o200n)) return;
	const identity = recordIdentity(file);
	const content = `${identity}:${file.size}:${file.mtimeNs}`;
	return { identity, content, stamp: `${content}:${file.ctimeNs}` };
}

async function replacementVersion(path: string) {
	return version(await lstat(path, { bigint: true }));
}

/** Capture both names before Windows gets its first chance to replace the record. */
export async function captureReplacement(temp: string, destination: string) {
	const [before, pending] = await Promise.all([replacementVersion(destination), replacementVersion(temp)]);
	return { temp, destination, before, pending };
}

type Replacement = Awaited<ReturnType<typeof captureReplacement>>;

async function stillCurrent({ temp, destination, before, pending }: Replacement) {
	return (
		!!before &&
		!!pending &&
		pending.stamp === (await replacementVersion(temp))?.stamp &&
		before.stamp === (await replacementVersion(destination))?.stamp
	);
}

/** Publish without deleting the old name or changing the bytes held by a reader. */
export async function replaceRecordFile(
	temp: string,
	destination: string,
	verifyCurrent: (replacementPin?: string) => Promise<void>,
	retry = true,
): Promise<void> {
	const original = process.platform === "win32" ? await captureReplacement(temp, destination) : undefined;
	await verifyCurrent();
	try {
		await rename(temp, destination);
	} catch (error) {
		if (!original || !blockedRename(error)) throw error;
		if (await replaceOpenFile(original, verifyCurrent, error, retry ? retryDelays : [])) return;

		if (!retry || !(await retryBlockedReplacement(original, verifyCurrent))) throw error;
	}
}

/** A retry must still own both files, the record lock and the checkout. */
export async function retryBlockedReplacement(
	original: Replacement,
	verifyCurrent: (replacementPin?: string) => Promise<void>,
): Promise<boolean> {
	const { temp, destination } = original;
	for (const [index, delay] of retryDelays.entries()) {
		await Bun.sleep(delay);
		await verifyCurrent();
		if (!(await stillCurrent(original))) return false;
		try {
			await rename(temp, destination);
			return true;
		} catch (retryError) {
			if (process.platform !== "win32" || !blockedRename(retryError)) throw retryError;
			// A reader denying DELETE may have left while a sharing reader still
			// holds the old file. Plain rename alone cannot finish that transition.
			if (await replaceOpenFile(original, verifyCurrent, retryError, retryDelays.slice(index + 1))) return true;
		}
	}
	return false;
}

function recordIdentity(file: BigIntStats) {
	return `${file.dev}:${file.ino}`;
}

async function releasePin(pin: string, identity: string, delays: readonly number[]) {
	for (let attempt = 0; ; attempt++) {
		try {
			const file = lstatSync(pin, { bigint: true, throwIfNoEntry: false });
			if (!file) return;
			if (!file.isFile() || recordIdentity(file) !== identity) {
				console.warn(`Temporary record link ${basename(pin)} changed. Left it untouched.`);
				return;
			}
			unlinkSync(pin);
			return;
		} catch (error) {
			// Only a successful publication can consume the unused retry budget.
			// Never roll a committed title change back over a cleanup error.
			const delay = delays[attempt];
			if (delay === undefined || !blockedRename(error)) {
				console.warn(`Could not remove temporary record link ${basename(pin)}. Inspect it after closing readers.`);
				return;
			}
			await Bun.sleep(delay);
		}
	}
}

// A Windows System reader can deny removal of the last name even with
// DELETE sharing. Keep the old bytes linked through the atomic rename.
async function replacePinned(
	original: Replacement,
	verifyCurrent: (replacementPin?: string) => Promise<void>,
	publish: () => boolean,
	delays: readonly number[],
) {
	const { before, pending, destination, temp } = original;
	const pin = join(dirname(destination), `.devkit-${randomUUID()}.tmp`);
	const current = (path: string) => version(lstatSync(path, { bigint: true }));
	if (!before || !pending || current(temp)?.stamp !== pending.stamp || current(destination)?.stamp !== before.stamp)
		return false;
	try {
		linkSync(destination, pin);
	} catch (error) {
		if (blockedRename(error) || (error as NodeJS.ErrnoException).code === "ENOTSUP") return false;
		throw error;
	}
	let published = false;
	try {
		// Linking changes ctime. Check identity, size and mtime against the
		// original, then require the new ctime across the full revision check.
		const linked = current(pin);
		if (linked?.content !== before.content) return false;
		await verifyCurrent(pin);
		if (
			current(temp)?.stamp !== pending.stamp ||
			current(pin)?.stamp !== linked.stamp ||
			current(destination)?.stamp !== linked.stamp
		)
			return false;
		published = publish();
		return published;
	} finally {
		await releasePin(pin, before.identity, published ? delays : []);
	}
}

// FileRenameInfoEx preserves existing readers on the old file. Revalidate
// after every failed rename, including attempts made under the move lock.
async function replaceOpenFile(
	original: Replacement,
	verifyCurrent: (replacementPin?: string) => Promise<void>,
	error: unknown,
	remainingDelays: readonly number[],
): Promise<boolean> {
	const { temp, destination } = original;
	await verifyCurrent();
	if (!(await stillCurrent(original))) throw error;
	const { dlopen } = await import("bun:ffi");
	const kernel = dlopen("kernel32.dll", {
		CreateFileW: { args: ["ptr", "u32", "u32", "ptr", "u32", "u32", "ptr"], returns: "u64" },
		SetFileInformationByHandle: { args: ["u64", "u32", "ptr", "u32"], returns: "i32" },
		GetLastError: { args: [], returns: "u32" },
		CloseHandle: { args: ["u64"], returns: "i32" },
	});
	const { CreateFileW, SetFileInformationByHandle, CloseHandle, GetLastError } = kernel.symbols;
	try {
		// Open just the temporary file with DELETE access, share all, OPEN_EXISTING.
		const name = Buffer.from(`${toNamespacedPath(temp)}\0`, "utf16le");
		const handle = CreateFileW(name, 0x10000, 7, null, 3, 0, null);
		if (handle === 0xffffffffffffffffn) return false;
		try {
			// FILE_RENAME_INFO on both Windows targets has a null, aligned 64-bit
			// RootDirectory followed by a byte count and the absolute UTF-16 name.
			const path = Buffer.from(toNamespacedPath(destination), "utf16le");
			const info = Buffer.alloc(24 + path.length);
			info.writeUInt32LE(0x1 | 0x2, 0); // REPLACE_IF_EXISTS | POSIX_SEMANTICS
			info.writeUInt32LE(path.length, 16);
			path.copy(info, 20);
			const fileRenameInfoEx = 22;
			const publish = () => SetFileInformationByHandle(handle, fileRenameInfoEx, info, info.length) !== 0;
			if (publish()) return true;
			const accessDenied = 5;
			// Disabling retries removes waits, not the atomic Windows fallback.
			if (GetLastError() !== accessDenied) return false;
			return await replacePinned(original, verifyCurrent, publish, remainingDelays);
		} finally {
			CloseHandle(handle);
		}
	} finally {
		kernel.close();
	}
}
