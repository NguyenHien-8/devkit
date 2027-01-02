import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { lstat, readlink, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import {
	directory,
	directoryIdentity,
	externalWorkspace,
	registry,
	scanSource,
	scopeWorkspace,
	sourceBinding,
} from "../../../../shared/external-storage.ts";
import { localGit, readOnlyGitEnvironment } from "../../../../shared/git.ts";
import type { Core } from "../../../app/devkit.ts";
import { assertActiveDataRoot } from "../../../infrastructure/storage/find-devkit-root.ts";
import { isWithin } from "../../../shared/path-within.ts";

import { execute } from "./execute.ts";

export function repositoryIdentity(core: Core, root: string) {
	const binding = sourceBinding(core.fs.rootDir);
	return createHash("sha256")
		.update(JSON.stringify(binding ? [registry(binding.workspace).id, binding.id] : ["local", directoryIdentity(root)]))
		.digest("hex");
}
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
export async function revision(root: string, signal: AbortSignal = new AbortController().signal) {
	return checkoutState(root, signal);
}

// Use the same checkout as revision(). Include untracked candidates for dirty
// local work, but never infer the denominator from imported modules.
export async function sourcePaths(root: string, signal: AbortSignal) {
	const output = await execute(
		root,
		[localGit(), "ls-files", "-t", "--cached", "--deleted", "--others", "--exclude-standard", "-z", "--", "."],
		signal,
		readOnlyGitEnvironment,
	);
	signal.throwIfAborted();
	if (output.exitCode || output.incomplete || output.stdout.includes("\ufffd"))
		throw new Error("Cannot inventory Git sources.");
	// A tracked file deleted only in the worktree has both cached and removed entries.
	const entries = output.stdout.split("\0").filter(Boolean);
	const removed = new Set(entries.filter((entry) => entry.startsWith("R ")).map((entry) => entry.slice(2)));
	return entries.map((entry) => entry.slice(2)).filter((path) => !removed.has(path));
}

// Compare the rest of a checkout after updating a Task or its evaluation policy.
// Full revision and reuse eligibility always come from the unfiltered check.
export async function revisionOutsideTask(root: string, taskFile: string, signal = new AbortController().signal) {
	if (!isWithin(root, taskFile)) return revision(root, signal);
	return checkoutState(root, signal, relative(root, taskFile).split(sep).join("/"));
}

export async function ignoredInventory(root: string, signal: AbortSignal) {
	const output = await execute(
		root,
		[localGit(), "ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z", "--", "."],
		signal,
		readOnlyGitEnvironment,
	);
	signal.throwIfAborted();
	if (output.incomplete || output.exitCode !== 0) throw new Error("Cannot verify Git inputs.");
	return output.stdout;
}

export function ignoredDigest(paths: string) {
	return paths ? createHash("sha256").update(paths).digest("hex") : undefined;
}

export function checkoutParent(root: string) {
	if (
		[
			"GIT_DIR",
			"GIT_WORK_TREE",
			"GIT_INDEX_FILE",
			"GIT_COMMON_DIR",
			"GIT_OBJECT_DIRECTORY",
			"GIT_ALTERNATE_OBJECT_DIRECTORIES",
			"GIT_SHALLOW_FILE",
			"GIT_GRAFT_FILE",
		].some((key) => process.env[key])
	)
		throw new Error("Clear Git checkout overrides before running checks.");
	let parent = root;
	while (!existsSync(join(parent, ".git"))) {
		if (parent === dirname(parent)) return null;
		parent = dirname(parent);
	}
	return parent;
}
async function checkoutState(root: string, signal: AbortSignal, taskPath?: string) {
	const paths = taskPath ? [".", ":(exclude,literal)" + taskPath] : ["."];
	const parent = checkoutParent(root);
	if (!parent) return null;
	const git = async (...args: string[]) => {
		const output = await execute(root, [localGit(), ...args], signal, readOnlyGitEnvironment);
		signal.throwIfAborted();
		if (output.incomplete || output.exitCode !== 0) throw new Error("Cannot verify Git inputs.");
		return output.stdout;
	};
	if (relative(parent, (await git("rev-parse", "--show-toplevel")).trimEnd()))
		throw new Error("Unexpected Git checkout.");
	const head = (await git("rev-parse", "--revs-only", "HEAD")).trim();
	if (head && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head)) throw new Error("Invalid Git HEAD.");
	const status = await git(
		"status",
		"--porcelain=v1",
		"-z",
		"--no-renames",
		"--untracked-files=all",
		"--ignore-submodules=none",
		"--",
		...paths,
	);
	// -v lowercases assume-unchanged entries, -f lowercases fsmonitor-valid
	// entries, and S marks skip-worktree. Read their bytes without mutating the index.
	const hidden = new Set<string>();
	const gitlinks = new Map<string, string>();
	for (const option of ["-v", "-f"]) {
		const entries = await git("ls-files", option, "--stage", "--full-name", "-z", "--", ".");
		for (const entry of entries.split("\0")) {
			if (!entry) continue;
			// The first tab separates the index header from a literal path (which can contain tabs).
			const delimiter = entry.indexOf("\t");
			if (delimiter < 0) throw new Error("Invalid Git index entry.");
			const path = entry.slice(delimiter + 1);
			if (/^[a-zS] /.test(entry)) hidden.add(path);
			if (entry.startsWith("160000 ", 2)) gitlinks.set(path, entry.slice(2, delimiter));
		}
	}
	const ignored = await ignoredInventory(root, signal);
	const hash = createHash("sha256")
		.update(status)
		.update(JSON.stringify([...hidden]));
	if (status)
		hash.update(
			await git(
				"diff",
				"--cached",
				"--ignore-submodules=none",
				"--no-ext-diff",
				"--raw",
				"--no-abbrev",
				"--no-renames",
				"-z",
				"--",
				...paths,
			),
		);
	for (const path of new Set([
		...hidden,
		...status
			.split("\0")
			.filter(Boolean)
			.map((item) => item.slice(3)),
	])) {
		hash.update(JSON.stringify(path));
		const file = resolve(parent, path);
		if (!isWithin(root, file)) throw new Error("Unexpected Git status path.");
		const info = await lstat(file).catch((e) => {
			if (e.code !== "ENOENT") throw e;
		});
		if (!info) continue;
		const folder = await realpath(dirname(file));
		if (folder !== root && !isWithin(root, folder)) throw new Error("Unsafe Git status path.");
		if (info.isSymbolicLink()) hash.update(await readlink(file));
		else if (info.isFile()) hash.update(await digest(file, signal));
		else if (!info.isDirectory() || !gitlinks.has(path)) throw new Error("Cannot verify a nested checkout.");
	}
	const dirty = Boolean(status) || hidden.size > 0;
	return {
		head: head || null,
		dirty,
		changes: dirty ? hash.digest("hex") : null,
		hidden: hidden.size || undefined,
		// The parent index pins commits but cannot certify the nested worktrees.
		submodules: gitlinks.size
			? createHash("sha256")
					.update(JSON.stringify([...gitlinks]))
					.digest("hex")
			: undefined,
		ignored: ignoredDigest(ignored),
	};
}

export async function digest(file: string, signal?: AbortSignal) {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024, signal })) hash.update(chunk);
	return hash.digest("hex");
}

export async function checkoutRevision(source: string, signal?: AbortSignal) {
	const git = await revision(source, signal);
	if (!git) return null;
	return { ...git, branch: await currentBranch(source, signal) };
}
export async function currentBranch(source: string, signal?: AbortSignal) {
	const ref = await execute(
		source,
		[localGit(), "symbolic-ref", "--quiet", "--short", "HEAD"],
		signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
		readOnlyGitEnvironment,
	);
	if (ref.incomplete || ![0, 1].includes(ref.exitCode)) throw new Error("Cannot verify Git branch.");
	return ref.exitCode ? null : ref.stdout.trim();
}
