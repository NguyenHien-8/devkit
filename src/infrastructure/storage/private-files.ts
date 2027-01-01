import { lstatSync, mkdirSync, readFileSync } from "node:fs";
import { assertOutsideGit, directory } from "../../../shared/external-storage.ts";
import { decodeUtf8 } from "./utf8.ts";

const info = (path: string) => lstatSync(path, { throwIfNoEntry: false });
export function privateDirectory(path: string, create: boolean) {
	if (!info(path)) {
		if (!create) return false;
		try {
			mkdirSync(path, { mode: 0o700 });
		} catch (error) {
			if (!info(path)) throw error;
		}
	}
	directory(path);
	assertOutsideGit(path);
	const stat = lstatSync(path);
	if (process.platform !== "win32" && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()))
		throw new Error("Use a private continuity directory owned by this user.");
	return true;
}

export function readPrivateFile(path: string) {
	const stat = info(path);
	if (!stat) return;
	if (!stat.isFile() || stat.nlink !== 1 || stat.size > 128 * 1024) throw new Error("Unsafe checkpoint file.");
	return decodeUtf8(readFileSync(path));
}
