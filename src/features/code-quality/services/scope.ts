import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { lstat, readlink, realpath } from "node:fs/promises";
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
import type { Invocation } from "./profiles.ts";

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
	if (head && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head)) throw new Error("Invalid Git HEAD.");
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
		else if (info.isFile()) hash.update(await digest(file));
		else throw new Error("Cannot verify a nested checkout.");
	}
	return { head: head || null, dirty: Boolean(status), changes: status ? hash.digest("hex") : null };
}

async function digest(file: string) {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(file)) hash.update(chunk);
	return hash.digest("hex");
}

// Include direct inputs even when ignored by Git. Keep contents out of the result.
export async function inputs(core: Core, root: string, bin: string, file?: string, plan?: Invocation[]) {
	const hash = createHash("sha256");
	hash.update(JSON.stringify([process.platform, process.arch, plan]));
	for (const key of Object.keys(process.env).sort()) {
		if (/^(?:[A-Z0-9]+_)*TEST_[A-Z0-9_]+$/.test(key) || key === "CI" || key === "NODE_ENV")
			hash.update(JSON.stringify([key, process.env[key]]));
	}
	const paths = [
		"package.json",
		"bun.lock",
		"bun.lockb",
		"bunfig.toml",
		"tsconfig.json",
		"biome.json",
		"biome.jsonc",
		...(file ? [file] : []),
		...(plan?.flatMap((pass) => pass.args.filter((arg) => arg.startsWith("./"))) ?? []),
	];
	for (const path of paths) {
		if (!existsSync(resolve(root, path))) continue;
		const { filePath } = await core.fs.resolveProjectFile(path);
		hash.update(JSON.stringify([path, filePath, await digest(filePath)]));
	}
	const physical = await realpath(bin);
	const binary = await lstat(physical, { bigint: true });
	hash.update(
		JSON.stringify([
			bin,
			physical,
			String(binary.dev),
			String(binary.ino),
			String(binary.size),
			String(binary.mtimeNs),
			String(binary.ctimeNs),
		]),
	);
	return hash.digest("hex");
}
