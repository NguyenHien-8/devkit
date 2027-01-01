import { lstatSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { directory } from "../../../shared/external-storage.ts";

// An absent optional collection is empty. A dangling link or inaccessible collection is not.
export async function physicalEntries(folder: string) {
	if (!lstatSync(folder, { throwIfNoEntry: false })) return [];
	directory(folder);
	return readdir(folder);
}
// Only replacePinned can supply a second name during the Windows retry.
export function requirePhysicalFile(path: string, replacementPin?: string) {
	const stat = lstatSync(path, { bigint: true });
	const pin = replacementPin ? lstatSync(replacementPin, { bigint: true }) : undefined;
	if (
		!stat.isFile() ||
		(pin ? !pin.isFile() || pin.ino !== stat.ino || pin.dev !== stat.dev || stat.nlink !== 2n : stat.nlink !== 1n)
	)
		throw new Error("Planning records must be regular unlinked files.");
}
