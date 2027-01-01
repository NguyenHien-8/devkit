import { readFileSync } from "node:fs";
import { join } from "node:path";

export const noticeFiles = ["LICENSE-Backlog.md", "LICENSE-groma.md", "fonts/DejaVu.txt", "fonts/OFL.txt"];

export function distributionNotices(
	required: boolean,
	directory = join(import.meta.dir, "../.github/license"),
): string {
	const notices: string[] = [];
	for (const name of noticeFiles) {
		try {
			const text = readFileSync(join(directory, name), "utf8").trim();
			if (!text || text.includes("*/") || /<\/style/i.test(text))
				throw new Error(`Invalid distribution notice: ${name}`);
			notices.push(text);
		} catch (error) {
			if (required || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		}
	}
	if (notices.length !== noticeFiles.length)
		console.warn("Missing third-party notices. For local use only. Do not distribute this build or exports.");
	return notices.join("\n\n");
}

declare const DEVKIT_DISTRIBUTION_NOTICES: string;
export function embeddedNotices(): string {
	return typeof DEVKIT_DISTRIBUTION_NOTICES === "undefined" ? distributionNotices(false) : DEVKIT_DISTRIBUTION_NOTICES;
}
