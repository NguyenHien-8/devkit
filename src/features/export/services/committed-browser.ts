import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { $ } from "bun";
import { resolveDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { isWithin } from "../../../shared/path-within.ts";

/** Read blobs from one commit, with no worktrees, branch tips, remote, or links into the publisher's checkout. */
export async function withCommittedBrowser(root: string, revision: string, publish: (root: string) => Promise<void>) {
	if (
		!/^[a-f0-9]{40}$/.test(revision) ||
		(await $`git rev-parse --verify ${revision + "^{commit}"}`.cwd(root).quiet()).text().trim() !== revision
	)
		throw new Error("--revision requires a full commit SHA");
	const directory = await mkdtemp(join(tmpdir(), "devkit-publication-"));
	try {
		const tree = (await $`git ls-tree -rz ${revision} -- .`.cwd(root).quiet()).text();
		const files = tree
			.split("\0")
			.filter((row) => row.startsWith("100"))
			.map((row) => row.slice(row.indexOf("\t") + 1));
		const regular = new Set(files);
		const configs = files.filter((name) => /(^|\/)(devkit\.config\.yml|\.?devkit\/config\.ya?ml)$/.test(name));
		if (!configs.length) throw new Error("No committed DevKit configuration");
		async function unpack(paths: string[]) {
			const archive = await $`git --literal-pathspecs archive --format=tar ${revision} -- ${paths}`.cwd(root).quiet();
			const blobs = await new Bun.Archive(archive.stdout).files();
			for (const [name, blob] of blobs) {
				if (!regular.has(name)) throw new Error("Unsupported publication entry");
				const target = resolve(directory, name);
				if (!isWithin(directory, target) || /(^|[\\/])\.git([\\/]|$)|[:\\]/i.test(name))
					throw new Error("Unsafe publication path");
				await Bun.write(target, blob);
			}
		}
		await unpack(configs);
		const data = new Set<string>();
		for (const name of configs) {
			const project = dirname(join(directory, name));
			const path = name.endsWith("devkit.config.yml") ? resolveDevKitDirectory(project).devkitDir : undefined;
			const folder = path ? join(dirname(name), path).replaceAll("\\", "/") : dirname(name).replaceAll("\\", "/");
			if (folder !== "." && files.some((file) => file.startsWith(folder + "/"))) data.add(folder);
		}
		if (data.size) await unpack([...data]);
		await $`git init -q ${directory}`.quiet();
		await publish(directory);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}
