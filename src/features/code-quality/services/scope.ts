import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, readFile, readlink, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import {
	directory,
	directoryIdentity,
	externalWorkspace,
	scanSource,
	scopeWorkspace,
	sourceBinding,
} from "../../../../shared/external-storage.ts";
import type { Core } from "../../../app/devkit.ts";
import { assertActiveDataRoot } from "../../../infrastructure/storage/find-devkit-root.ts";
import { isWithin } from "../../../shared/path-within.ts";

export async function qualitySource(core: Core) {
	const data = core.fs.rootDir;
	await assertActiveDataRoot(data);
	const config = await core.fs.loadConfig({ useCache: false });
	if (!config || config.projects?.length || externalWorkspace(data) || scopeWorkspace(data))
		throw new Error("Choose one source project for quality checks.");
	const root = directory(scanSource(data));
	const binding = sourceBinding(data);
	const project = createHash("sha256")
		.update(JSON.stringify([data, binding?.generation, directoryIdentity(root)]))
		.digest("hex");
	return { root, project };
}

// Fingerprint dirty bytes too: two edits to an already-modified file have identical Git status.
export async function revision(core: Core, root: string) {
	if (process.env.GIT_DIR || process.env.GIT_WORK_TREE || process.env.GIT_INDEX_FILE)
		throw new Error("Clear Git checkout overrides before running checks.");
	let parent = root;
	while (!existsSync(join(parent, ".git"))) {
		if (parent === dirname(parent)) return null;
		parent = dirname(parent);
	}
	const git = (...args: string[]) => core.git.readGit(args, undefined, root);
	if (relative(parent, (await git("rev-parse", "--show-toplevel")).trimEnd()))
		throw new Error("Unexpected Git checkout.");
	const head = (await git("rev-parse", "--revs-only", "HEAD")).trim();
	const status = await git("status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", ".");
	const hash = createHash("sha256").update(status);
	if (status)
		hash.update(
			await git("diff", "--cached", "--no-ext-diff", "--raw", "--no-abbrev", "--no-renames", "-z", "--", "."),
		);
	for (const item of status.split("\0").filter(Boolean)) {
		const file = resolve(parent, item.slice(3));
		if (!isWithin(root, file)) throw new Error("Unexpected Git status path.");
		const info = await lstat(file).catch((e) => {
			if (e.code !== "ENOENT") throw e;
		});
		if (!info) continue;
		const folder = await realpath(dirname(file));
		if (folder !== root && !isWithin(root, folder)) throw new Error("Unsafe Git status path.");
		if (info.isSymbolicLink()) hash.update(await readlink(file));
		else if (info.isFile())
			hash.update(
				createHash("sha256")
					.update(await readFile(file))
					.digest(),
			);
		else throw new Error("Cannot verify a nested checkout.");
	}
	return { head: head || null, dirty: Boolean(status), changes: status ? hash.digest("hex") : null };
}
