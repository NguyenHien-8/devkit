import { lstat, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { localGit } from "../../../shared/git.ts";
import type { DevKitConfig } from "../../features/settings/types/settings.ts";
import type { GitCheckout, RecordCheckouts } from "./stable-read.ts";

/**
 * The closest folder upwards with the requested Git marker, or null. Links
 * are followed. An entry that cannot be checked counts too, so that Git is asked and reports the problem.
 */
async function checkoutRoot(folder: string, marker = ".git"): Promise<string | null> {
	const current = await realpath(folder).catch(() => folder);
	const hasGitEntry = await lstat(join(current, marker)).then(
		() => true,
		(error) => error.code !== "ENOENT",
	);
	if (hasGitEntry) return current;
	const parent = dirname(current);
	return parent === current ? null : checkoutRoot(parent, marker);
}

export class RepositoryRoots {
	private readonly gitCheckouts = new Map<string, Promise<GitCheckout | null>>();
	constructor(
		private readonly projectRoot: string,
		private readonly loadConfig: () => Promise<DevKitConfig | null>,
	) {}
	/** A missing checkout is conclusive for ordinary folders. Leave bare repositories
	 * (HEAD without .git) and unusual Git environments to Git itself. Never cache a miss. */
	async projectCheckoutRoot(): Promise<string | null | undefined> {
		const checkout = await this.getGitCheckout();
		if (checkout) return checkout.root;
		if (process.env.GIT_DIR || (await checkoutRoot(this.projectRoot, "HEAD"))) return undefined;
		return null;
	}

	/** The checkout of a project root, for locks and edits. A read of record files needs `getRecordCheckouts`, because the
	 * files can be in another checkout. */
	async getGitCheckout(projectRoot = this.projectRoot): Promise<GitCheckout | null> {
		if ((await this.loadConfig())?.filesystemOnly) return null;
		return this.findGitCheckout(projectRoot);
	}

	/**
	 * The checkouts that have the record files in these folders. A read must watch them, because Git can replace the files
	 * during the read, also with `filesystem_only: true`. Usually it is only the checkout of the project root. But the
	 * devkit folder, or a folder in it, can be a link into another repository or worktree, or a repository itself.
	 */
	async getRecordCheckouts(folders: string[]): Promise<RecordCheckouts> {
		const checkouts: GitCheckout[] = [];
		for (const root of new Set(await Promise.all(folders.map((folder) => checkoutRoot(folder))))) {
			const checkout = await this.findRecordCheckout(root);
			if (checkout === "unknown") return "unknown";
			if (checkout) checkouts.push(checkout);
		}
		return checkouts;
	}

	private async findRecordCheckout(root: string | null): Promise<GitCheckout | null | "unknown"> {
		const isProjectCheckout = root === (await checkoutRoot(this.projectRoot));
		if (isProjectCheckout && !(await this.loadConfig())?.filesystemOnly) return this.getGitCheckout();
		if (!root) return null;
		// In a Git hook these variables make Git answer for the repository of the hook, also in another repository.
		if (!isProjectCheckout && (process.env.GIT_DIR || process.env.GIT_INDEX_FILE)) return "unknown";
		// Edits do not need this checkout, so a read goes on when Git cannot find it.
		const checkout = await this.findGitCheckout(root).catch(() => "unknown" as const);
		if (checkout === null || checkout === "unknown") return checkout;
		return { ...checkout, onlyForReads: true };
	}

	private async findGitCheckout(folder: string): Promise<GitCheckout | null> {
		const known = this.gitCheckouts.get(folder);
		if (known) return known;
		const pending = this.discoverGitCheckout(folder);
		this.gitCheckouts.set(folder, pending);
		try {
			const checkout = await pending;
			if (!checkout) this.gitCheckouts.delete(folder);
			return checkout;
		} catch (error) {
			this.gitCheckouts.delete(folder);
			throw error;
		}
	}

	private async discoverGitCheckout(folder: string): Promise<GitCheckout | null> {
		const realFolder = await realpath(folder).catch((error) => {
			if (error.code === "ENOENT") return null;
			throw error;
		});
		if (!realFolder) return null;
		// Avoid invoking Git for ordinary filesystem projects. A checkout with
		// broken metadata must still fail closed before using a private lock.
		if (!process.env.GIT_DIR && !(await checkoutRoot(realFolder))) return null;
		try {
			const subprocess = Bun.spawn(
				[
					localGit(),
					"rev-parse",
					"--git-common-dir",
					"--git-path",
					"index",
					"--git-path",
					"HEAD",
					"--show-prefix",
					"--show-toplevel",
				],
				{
					cwd: folder,
					stdin: "ignore",
					stdout: "pipe",
					stderr: "ignore",
					env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" } as Record<string, string>,
				},
			);
			const [exitCode, stdout] = await Promise.all([subprocess.exited, new Response(subprocess.stdout).text()]);
			const [commonDir, index, head, prefix = "", root] = stdout.split(/\r?\n/);
			if (exitCode !== 0 || !commonDir || !index || !head) throw new Error("Cannot locate the Git checkout.");
			return {
				root,
				directory: await realpath(resolve(folder, commonDir)),
				index: resolve(folder, index),
				head: resolve(folder, head),
				prefix,
			};
		} catch (cause) {
			throw new Error(`Cannot locate the shared Git lock for ${folder}. Check the checkout before writing.`, {
				cause,
			});
		}
	}
}
