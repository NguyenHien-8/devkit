import { createHash, randomUUID } from "node:crypto";
import { lstatSync, readdirSync } from "node:fs";
import { link, mkdir, readdir, readFile, rename, rmdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { directory, inside } from "../../../shared/external-storage.ts";
import { assertActiveLocksHeld } from "../../../shared/file-lock.ts";
import { resolveDevKitDirectory } from "./devkit-directory.ts";
import { replaceRecordFile } from "./replace-record.ts";

export function exists(path: string) {
	return Boolean(lstatSync(path, { throwIfNoEntry: false }));
}

export async function atomicFile(
	path: string,
	contents: string,
	mode: "create" | "replace" = "replace",
	durable = false,
) {
	const temporary = join(dirname(path), ".pending-" + randomUUID());
	await writeFile(temporary, contents, { flag: "wx", mode: 0o600, flush: durable });
	const pending = lstatSync(temporary, { bigint: true });
	try {
		assertActiveLocksHeld();
		if (mode === "replace" && exists(path))
			return await replaceRecordFile(temporary, path, async () => assertActiveLocksHeld());
		// Never clobber a configuration another process created after the initial read.
		await link(temporary, path);
	} finally {
		const file = lstatSync(temporary, { bigint: true, throwIfNoEntry: false });
		if (file && file.dev === pending.dev && file.ino === pending.ino)
			await unlink(temporary).catch((error) => {
				if (error.code !== "ENOENT") throw error;
			});
	}
}

/** Inventory every file, including attachments, without following links. */
export async function inventory(root: string, paths: string[], copyTo?: string) {
	const hash = createHash("sha256");
	async function visit(path: string) {
		const full = join(root, path);
		const stat = lstatSync(full);
		if (!inside(root, full) || stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1)))
			throw new Error("Unsafe storage entry: " + full);
		hash.update(JSON.stringify([path, stat.isDirectory(), stat.isDirectory() ? 0 : stat.size]));
		if (stat.isDirectory()) {
			directory(full);
			if (copyTo) await mkdir(join(copyTo, path), { recursive: true });
			for (const child of (await readdir(full)).sort()) await visit(join(path, child));
		} else {
			const data = await readFile(full);
			hash.update(data);
			if (copyTo) {
				await mkdir(dirname(join(copyTo, path)), { recursive: true });
				await writeFile(join(copyTo, path), data, { flag: "wx" });
			}
		}
	}
	for (const path of paths) await visit(path);
	return hash.digest("hex");
}

export function transferPaths(root: string) {
	const { devkitPath, configPath } = resolveDevKitDirectory(root);
	if (!devkitPath || !configPath) throw new Error("No configured DevKit project at " + root);
	directory(devkitPath);
	if (!inside(root, devkitPath) || devkitPath === root || !inside(root, configPath))
		throw new Error("Invalid records directory");
	const paths = [relative(root, devkitPath)];
	if (!inside(devkitPath, configPath)) paths.push(relative(root, configPath));
	for (const bundle of ["groma", ".groma", "docs/architecture/groma"]) {
		const full = join(root, bundle);
		if (exists(full) && !inside(devkitPath, full)) {
			directory(full);
			paths.push(bundle);
		}
	}
	return paths;
}

export async function copyVerified(from: string, to: string) {
	const paths = transferPaths(from);
	const before = await inventory(from, paths);
	const copied = await inventory(from, paths, to);
	if (before !== copied || before !== (await inventory(to, paths)) || before !== (await inventory(from, paths)))
		throw new Error("Records changed during transfer. Stop writers and retry.");
	return paths;
}

/** Unlike local projects, external records must never mount another project's tree. */
export function assertIsolatedTree(root: string, folder: string) {
	if (!inside(root, folder) || root === folder) throw new Error("Unsafe project directory: " + folder);
	if (!exists(folder)) return;
	directory(folder);
	function visit(current: string) {
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			const path = join(current, entry.name);
			if (entry.isSymbolicLink() || (entry.isFile() && lstatSync(path).nlink !== 1))
				throw new Error("Unsafe linked storage entry: " + path);
			if (entry.isDirectory()) visit(path);
		}
	}
	visit(folder);
}

/** A durable receipt is written after verification and before the first rename.
 * On restart, only resume when every published or pending part matches the original. */
export async function restoreCheckout(
	from: string,
	target: string,
	id: string,
	paths: string[],
	digest: string,
	apply: boolean,
) {
	const stage = join(target, ".devkit-restore-" + id);
	const receipt = join(stage, ".verified");
	const config = resolveDevKitDirectory(from).configPath;
	const order = paths
		.slice()
		.sort(
			(a, b) =>
				Number(Boolean(config && inside(join(from, a), config))) -
				Number(Boolean(config && inside(join(from, b), config))),
		);
	if (exists(stage)) {
		directory(stage);
		if (!exists(receipt) || !lstatSync(receipt).isFile() || (await readFile(receipt, "utf8")) !== digest)
			throw new Error("Unverified or changed transfer. Review " + stage + " before retrying.");
		for (const path of paths) {
			const pending = exists(join(stage, path));
			if (
				pending === exists(join(target, path)) ||
				(await inventory(pending ? stage : target, [path])) !== (await inventory(from, [path]))
			)
				throw new Error("A transfer file changed. Review " + path + " before retrying.");
		}
	} else {
		if (
			resolveDevKitDirectory(target).configPath ||
			paths.some((path) => exists(join(target, path.split(/[\\/]/)[0] ?? path)))
		)
			throw new Error("Destination contains records or a conflicting folder. No files were overwritten.");
		if (!apply) return;
		await mkdir(stage, { mode: 0o700 });
		await copyVerified(from, stage);
		if ((await inventory(stage, paths)) !== digest) throw new Error("Source changed during restore.");
		await atomicFile(receipt, digest);
	}
	if (!apply) return;
	const published: string[] = [];
	try {
		for (const path of order) {
			if (!exists(join(stage, path))) continue;
			const destination = join(target, path);
			if (exists(destination)) throw new Error("Destination is occupied: " + destination);
			await mkdir(dirname(destination), { recursive: true });
			directory(dirname(destination));
			assertActiveLocksHeld();
			await rename(join(stage, path), destination);
			published.push(path);
		}
		if ((await inventory(target, paths)) !== digest) throw new Error("Published data failed verification.");
	} catch (error) {
		for (const path of published.reverse()) await rename(join(target, path), join(stage, path));
		throw error;
	}
	await unlink(receipt);
	for (const path of paths) {
		let parent = dirname(join(stage, path));
		while (parent !== stage && inside(stage, parent)) {
			await rmdir(parent).catch(() => {});
			parent = dirname(parent);
		}
	}
	await rmdir(stage);
}
