import { execFileSync } from "node:child_process";
import { realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { sha256 } from "../../src/features/code-quality/services/artifact.ts";
import { isWithin } from "../../src/shared/path-within.ts";

// Resolve the caller's temporary base once. Never follow the artifact directory itself.
export async function campaignDirectory(root: string, directory: string) {
	const path = resolve(directory);
	const parent = await realpath(dirname(path));
	if (!basename(path) || parent === root || isWithin(root, parent))
		throw new Error("Select a coverage directory outside the checkout.");
	return join(parent, basename(path));
}

export function ciContext() {
	const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
	const revision = git("rev-parse", "HEAD").trim();
	if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== revision) throw new Error("Wrong tested checkout.");
	if (process.env.GITHUB_SHA) git("diff", "--no-ext-diff", "--no-textconv", "--quiet", "HEAD", "--");
	const index = git("ls-files", "--stage", "-z");
	return {
		schemaVersion: 1,
		revision,
		repository: process.env.GITHUB_REPOSITORY ?? "local",
		run: [process.env.GITHUB_RUN_ID, process.env.GITHUB_RUN_ATTEMPT].join("-"),
		index: sha256(index),
		platform: process.platform + "-" + process.arch,
	};
}
