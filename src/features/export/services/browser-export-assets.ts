import type { Stats } from "node:fs";
import { copyFile, lstat, mkdir, realpath, rename, rm, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";
import { assetSourceRoot, isAssetName, sourceAsset } from "../../../infrastructure/storage/assets.ts";
import type { BrowserSnapshot } from "../web/lib/browser-snapshot.ts";

const ASSETS = "assets";
const ASSET_MANIFEST = ".devkit-export-assets.json";

type MarkdownNode = ReturnType<typeof fromMarkdown> | ReturnType<typeof fromMarkdown>["children"][number];

function markdownLinks(markdown: string): string[] {
	const urls: string[] = [];
	const definitions = new Map<string, string>();
	const references = new Set<string>();
	const visit = (node: MarkdownNode): void => {
		switch (node.type) {
			case "link":
			case "image":
				urls.push(node.url);
				break;
			case "definition":
				if (!definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
				break;
			case "linkReference":
			case "imageReference":
				references.add(node.identifier);
				break;
		}
		if ("children" in node) node.children.forEach(visit);
	};
	visit(fromMarkdown(markdown));
	for (const reference of references) {
		const url = definitions.get(reference);
		if (url !== undefined) urls.push(url);
	}
	return urls;
}

function assetName(href: string): string | undefined {
	const path = href.replace(/^\.?\//, "").split(/[?#]/, 1)[0] ?? "";
	if (!path.startsWith(`${ASSETS}/`)) return undefined;
	try {
		const name = decodeURIComponent(path.slice(ASSETS.length + 1));
		return isAssetName(name) ? name : undefined;
	} catch {
		return undefined;
	}
}

function publishedAssetNames(snapshot: BrowserSnapshot): string[] {
	const records = [
		...(snapshot.tasks ?? []),
		...(snapshot.drafts ?? []),
		...(snapshot.docs ?? []),
		...(snapshot.decisions ?? []),
		...(snapshot.milestones ?? []),
	];
	const urls = records.flatMap((record) => markdownLinks(record.rawContent ?? ""));
	return [...new Set(urls.map(assetName).filter((name) => name !== undefined))].sort();
}

async function existingFile(path: string): Promise<Stats | undefined> {
	try {
		return await lstat(path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
}

async function outputAsset(output: string, name: string): Promise<string> {
	let path = output;
	for (const part of [ASSETS, ...name.split("/")]) {
		path = join(path, part);
		if ((await existingFile(path))?.isSymbolicLink()) {
			throw new Error(`Cannot export through a symbolic link: ${path}`);
		}
	}
	return path;
}

async function existingAssetPath(path: string): Promise<string | undefined> {
	if (!(await existingFile(path))) return undefined;
	return await realpath(path);
}

async function readAssetManifest(path: string): Promise<Set<string>> {
	const entry = await existingFile(path);
	if (!entry) return new Set();
	if (!entry.isFile()) throw new Error(`Cannot use the export asset list at ${path}`);
	const files: unknown = await Bun.file(path).json();
	if (!Array.isArray(files) || !files.every((name) => typeof name === "string" && isAssetName(name))) {
		throw new Error(`Invalid export asset list at ${path}`);
	}
	return new Set(files);
}

async function writeAssetManifest(path: string, names: Iterable<string>): Promise<void> {
	const temporaryPath = `${path}.${crypto.randomUUID()}.tmp`;
	try {
		await Bun.write(temporaryPath, JSON.stringify([...names]));
		await rename(temporaryPath, path);
	} finally {
		await rm(temporaryPath, { force: true });
	}
}

async function sourceAttachments(devkitDir: string, snapshot: BrowserSnapshot): Promise<Map<string, string>> {
	const assets = await assetSourceRoot(devkitDir);
	const sources = new Map<string, string>();
	for (const name of publishedAssetNames(snapshot)) {
		const source = assets && (await sourceAsset(assets, name));
		if (!source && snapshot.revision) throw new Error(`Missing published attachment: ${name}`);
		if (source) sources.set(name, source);
	}
	return sources;
}

/** Copy project attachments and return cleanup to run after the new page is in place. */
export async function copyBrowserAttachments(
	devkitDir: string,
	outputDir: string,
	snapshot: BrowserSnapshot,
	directories = new Map<string, string>(),
): Promise<() => Promise<void>> {
	const manifest = join(outputDir, ASSET_MANIFEST);
	const previous = await readAssetManifest(manifest);
	const previousPaths = await Promise.all(
		[...previous].map(async (name) => existingAssetPath(await outputAsset(outputDir, name))),
	);
	const ownedPaths = new Set(previousPaths.filter((path) => path !== undefined));
	const next = await sourceAttachments(devkitDir, snapshot);
	for (const { id, snapshot: data } of snapshot.workspace?.projects ?? []) {
		const source = directories.get(id);
		if (!source) throw new Error("Missing published attachment source");
		for (const [name, path] of await sourceAttachments(source, data)) {
			const target = `projects/${id}/${name}`;
			if (next.has(target)) throw new Error("Conflicting project attachments");
			next.set(target, path);
		}
	}
	const copies: Array<{ source: string; target: string }> = [];
	for (const [name, source] of next) {
		const target = await outputAsset(outputDir, name);
		const existing = await existingAssetPath(target);
		if (existing !== undefined && !ownedPaths.has(existing)) {
			throw new Error(`Cannot overwrite an existing site asset: ${target}`);
		}
		copies.push({ source, target });
	}

	const owned = [...new Set([...previous, ...next.keys()])];
	// Keep track of additions before writing so an interrupted export can be safely retried.
	if (!snapshot.revision && owned.length > 0) await writeAssetManifest(manifest, owned);
	for (const { source, target } of copies) {
		await mkdir(dirname(target), { recursive: true });
		await copyFile(source, target);
	}
	// Differently cased references may name the same file on the output filesystem.
	const retainedPaths = new Set(await Promise.all(copies.map(({ target }) => realpath(target))));
	const stalePaths = [...ownedPaths].filter((path) => !retainedPaths.has(path));

	return async () => {
		for (const path of stalePaths) {
			if (await existingFile(path)) await unlink(path);
		}
		if (!snapshot.revision && next.size > 0) await writeAssetManifest(manifest, next.keys());
		else if (previous.size > 0) await unlink(manifest);
	};
}
