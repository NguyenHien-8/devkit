import { execFileSync } from "node:child_process";
import { sha256 } from "../../src/features/code-quality/services/artifact.ts";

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
