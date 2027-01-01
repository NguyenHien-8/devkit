import { lstat, rename } from "node:fs/promises";
import { toNamespacedPath } from "node:path";

function blockedRename(error: unknown) {
	const code = (error as NodeJS.ErrnoException).code;
	return code === "EPERM" || code === "EACCES" || code === "EBUSY";
}

async function replacementVersion(path: string) {
	const file = await lstat(path, { bigint: true });
	if (!file.isFile() || !(file.mode & 0o200n)) return;
	return [file.dev, file.ino, file.size, file.mtimeNs, file.ctimeNs].join(":");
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
		pending === (await replacementVersion(temp)) &&
		before === (await replacementVersion(destination))
	);
}

/** Publish without deleting the old name or changing the bytes held by a reader. */
export async function replaceRecordFile(
	temp: string,
	destination: string,
	verifyCurrent: () => Promise<void>,
	retry = true,
): Promise<void> {
	const original = process.platform === "win32" ? await captureReplacement(temp, destination) : undefined;
	await verifyCurrent();
	try {
		await rename(temp, destination);
	} catch (error) {
		if (!original || !blockedRename(error)) throw error;
		if (await replaceOpenFile(original, verifyCurrent, error)) return;

		if (!retry || !(await retryBlockedReplacement(original, verifyCurrent))) throw error;
	}
}

/** A retry must still own both files, the record lock and the checkout. */
export async function retryBlockedReplacement(
	original: Replacement,
	verifyCurrent: () => Promise<void>,
): Promise<boolean> {
	const { temp, destination } = original;
	for (const delay of [10, 25, 50, 100, 200, 400, 800]) {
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
			if (await replaceOpenFile(original, verifyCurrent, retryError)) return true;
		}
	}
	return false;
}

// FileRenameInfoEx preserves existing readers on the old file. Revalidate
// after every failed rename, including attempts made under the move lock.
async function replaceOpenFile(
	original: Replacement,
	verifyCurrent: () => Promise<void>,
	error: unknown,
): Promise<boolean> {
	const { temp, destination } = original;
	await verifyCurrent();
	if (!(await stillCurrent(original))) throw error;
	const { dlopen } = await import("bun:ffi");
	const kernel = dlopen("kernel32.dll", {
		CreateFileW: { args: ["ptr", "u32", "u32", "ptr", "u32", "u32", "ptr"], returns: "u64" },
		SetFileInformationByHandle: { args: ["u64", "u32", "ptr", "u32"], returns: "i32" },
		CloseHandle: { args: ["u64"], returns: "i32" },
	});
	const { CreateFileW, SetFileInformationByHandle, CloseHandle } = kernel.symbols;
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
			return SetFileInformationByHandle(handle, fileRenameInfoEx, info, info.length) !== 0;
		} finally {
			CloseHandle(handle);
		}
	} finally {
		kernel.close();
	}
}
