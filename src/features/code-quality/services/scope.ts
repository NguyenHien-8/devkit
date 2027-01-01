import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { lstat, readlink, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import {
	directory,
	directoryIdentity,
	externalWorkspace,
	scanSource,
	scopeWorkspace,
	sourceBinding,
} from "../../../../shared/external-storage.ts";
import { localGit, readOnlyGitEnvironment } from "../../../../shared/git.ts";
import type { Core } from "../../../app/devkit.ts";
import { assertActiveDataRoot } from "../../../infrastructure/storage/find-devkit-root.ts";
import { isWithin } from "../../../shared/path-within.ts";
import type { Check } from "../domain/reports.ts";
import { execute } from "./execute.ts";
import { type Invocation, type ProfileSelection, profileSelection, testExecutable } from "./profiles.ts";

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

// Used only to compare the rest of a checkout after updating the authoritative Task.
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

async function checkoutState(root: string, signal: AbortSignal, taskPath?: string) {
	const paths = taskPath ? [".", ":(exclude,literal)" + taskPath] : ["."];
	if (process.env.GIT_DIR || process.env.GIT_WORK_TREE || process.env.GIT_INDEX_FILE)
		throw new Error("Clear Git checkout overrides before running checks.");
	let parent = root;
	while (!existsSync(join(parent, ".git"))) {
		if (parent === dirname(parent)) return null;
		parent = dirname(parent);
	}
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

async function digest(file: string, signal?: AbortSignal) {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024, signal })) hash.update(chunk);
	return hash.digest("hex");
}

// Record direct inputs, local config chains and installed entrypoints. A lockfile
// does not prove the contents of an installed dependency tree.
export async function inputs(
	core: Core,
	root: string,
	bin: string,
	file?: string,
	plan?: Invocation[] | ProfileSelection,
	check: Check = "test",
	signal?: AbortSignal,
) {
	const hash = createHash("sha256");
	const seen = new Set<string>();
	const reasons = new Set<string>();
	const selection = Array.isArray(plan) ? profileSelection(plan) : plan;
	hash.update(JSON.stringify([check, process.platform, process.arch, selection?.digest, selection?.passes]));
	async function include(path: string, external = false) {
		signal?.throwIfAborted();
		const absolute = resolve(root, path);
		if (!external && !isWithin(root, absolute)) {
			reasons.add("outside-project");
			return;
		}
		if (!existsSync(absolute)) {
			hash.update(JSON.stringify([path, null]));
			return;
		}
		try {
			const physical = external ? await realpath(absolute) : (await core.fs.resolveProjectFile(absolute)).filePath;
			hash.update(JSON.stringify([absolute, physical]));
			if (seen.has(physical)) return physical;
			if (!(await lstat(physical)).isFile()) throw new Error("Expected a regular input.");
			hash.update(await digest(physical, signal));
			seen.add(physical);
			return physical;
		} catch {
			reasons.add("unreadable-input");
		}
	}
	await include(bin, true);
	if (!seen.size) throw new Error("Cannot fingerprint the selected tool.");
	const paths = [
		"package.json",
		"bun.lock",
		"bun.lockb",
		"package-lock.json",
		"yarn.lock",
		"pnpm-lock.yaml",
		"bunfig.toml",
		"tsconfig.json",
		"biome.json",
		"biome.jsonc",
		".editorconfig",
		".gitignore",
	];
	for (const directory of ["engines/groma", "engines/groma/plugins"]) {
		if (!existsSync(join(root, directory, "package.json"))) continue;
		for (const name of ["package.json", "tsconfig.json", "bun.lock", "bunfig.toml", ".gitignore"])
			paths.push(`${directory}/${name}`);
		if (existsSync(join(root, directory, "node_modules"))) reasons.add("installed-dependencies");
	}
	if (check === "test") {
		if (file) paths.push(file);
		for (const pass of selection?.passes ?? []) paths.push(...pass.files.map((path) => "./" + path));
	}
	for (const path of paths) await include(path);
	if (check !== "biome") {
		for (const path of [".env", ".env.local", ".env.test", ".env.test.local"]) await include(path);
		for (const [key, value] of Object.entries(process.env).sort(([a], [b]) => a.localeCompare(b))) {
			if (
				!/^(?:(?:[A-Z0-9]+_)*TEST_[A-Z0-9_]+|CI|RUN_INTERACTIVE_TUI_TESTS|NODE_ENV|NODE_OPTIONS|BUN_OPTIONS|PATH)$/i.test(
					key,
				)
			)
				continue;
			hash.update(JSON.stringify([key, value]));
		}
		// Only the launching environment can name a trusted executable outside the checkout.
		for (const env of [process.env, ...(Array.isArray(plan) ? plan : []).map((pass) => pass.env ?? {})]) {
			for (const [key, value] of Object.entries(env)) {
				if (!value || !testExecutable.test(key)) continue;
				const path = env === process.env && !/[\\/]/.test(value) ? (Bun.which(value, { cwd: root }) ?? value) : value;
				const bundle = /_BUNDLE$/i.test(key);
				const physical = await include(path, env === process.env);
				if (!physical) reasons.add("unresolved-executable");
				else if (env !== process.env)
					selection?.executables.push({ path: relative(root, resolve(root, path)).split(sep).join("/"), bundle });
				if (bundle) reasons.add("bundle-assets");
			}
		}
		if (plan && !Array.isArray(plan)) {
			for (const executable of plan.executables) {
				if (!(await include(executable.path))) reasons.add("unresolved-executable");
				if (executable.bundle) reasons.add("bundle-assets");
			}
		}
	}
	const configs = paths.filter((path) => /(?:^|\/)(?:tsconfig\.json|biome\.jsonc?|bunfig\.toml)$/.test(path));
	const visited = new Set<string>();
	for (const path of configs) {
		signal?.throwIfAborted();
		if (visited.has(path) || !existsSync(resolve(root, path))) continue;
		visited.add(path);
		try {
			const text = await core.fs.readProjectFileText(path);
			const parsed = path.endsWith("bunfig.toml") ? Bun.TOML.parse(text) : Bun.JSONC.parse(text);
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid configuration.");
			const config: Record<string, unknown> = { ...parsed };
			const references: unknown[] = [config.extends];
			if (path.endsWith("bunfig.toml")) {
				references.push(config.preload);
				if (config.test !== undefined) {
					if (!config.test || typeof config.test !== "object") throw new Error("Invalid test configuration.");
					if ("preload" in config.test) references.push(config.test.preload);
				}
			} else if (config.references !== undefined) {
				if (!Array.isArray(config.references)) throw new Error("Invalid project references.");
				for (const ref of config.references) {
					if (typeof ref?.path !== "string") throw new Error("Invalid project reference.");
					references.push(ref.path);
				}
			}
			for (const ref of references.flat()) {
				if (ref === undefined) continue;
				if (typeof ref !== "string" || !ref) {
					reasons.add("unresolved-config");
					continue;
				}
				let target = resolve(root, dirname(path), ref);
				if (!isWithin(root, target)) {
					reasons.add("outside-project");
					continue;
				}
				if (!existsSync(target) && existsSync(target + ".json")) target += ".json";
				if (existsSync(join(target, "tsconfig.json"))) target = join(target, "tsconfig.json");
				if (!existsSync(target)) {
					reasons.add("unresolved-config");
					continue;
				}
				const physical = await include(target);
				if (physical && /\.jsonc?$/.test(target)) configs.push(relative(root, physical));
			}
		} catch {
			reasons.add("unresolved-config");
		}
	}
	if (existsSync(join(root, "node_modules"))) reasons.add("installed-dependencies");
	if (existsSync(join(root, "package.json"))) {
		const manifest = JSON.parse(await core.fs.readProjectFileText("package.json"));
		const packages = Object.keys({
			...manifest.dependencies,
			...manifest.devDependencies,
			...manifest.optionalDependencies,
			...manifest.peerDependencies,
		}).sort();
		if (packages.length) reasons.add("installed-dependencies");
		for (const name of packages) {
			signal?.throwIfAborted();
			if (!/^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(name)) continue;
			const pkg = await include(join("node_modules", name, "package.json"));
			if (!pkg) continue;
			try {
				const metadata = JSON.parse(await core.fs.readProjectFileText(pkg));
				const binaries = typeof metadata.bin === "object" ? Object.values(metadata.bin ?? {}) : [metadata.bin];
				for (const entry of [
					metadata.main || "index.js",
					metadata.module,
					metadata.types || metadata.typings || "index.d.ts",
					...binaries,
				])
					if (typeof entry === "string" && entry) await include(resolve(dirname(pkg), entry));
			} catch {
				reasons.add("unresolved-package");
			}
		}
	}
	if (check === "types") reasons.add("project-script");
	return { fingerprint: hash.digest("hex"), limitations: [...reasons].sort(), selection };
}
