import { lstat, mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { AssetSaveInput, SavedAsset } from "../../features/records/types/records.ts";
import { RecordRefusedError } from "../../shared/entity-id.ts";
import { isWithin } from "../../shared/path-within.ts";
import { sha256Hex } from "../../shared/revision.ts";

type MarkdownRoot = ReturnType<typeof fromMarkdown>;
type MarkdownNode = MarkdownRoot | MarkdownRoot["children"][number];

export const MAX_ASSET_BYTES = 20 * 1024 * 1024;

export const ASSET_MIME_TYPES: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	avif: "image/avif",
	svg: "image/svg+xml",
	pdf: "application/pdf",
};

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "avif", "svg"]);

function inferExtensionFromMime(mimeType: string | undefined): string | undefined {
	if (!mimeType) return undefined;
	const clean = mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
	for (const [ext, knownMime] of Object.entries(ASSET_MIME_TYPES)) {
		if (knownMime === clean) return ext;
	}
	return undefined;
}

function parseAssetFilename(rawName: string, mimeType?: string): { stem: string; ext: string; mime: string } {
	const base = basename(rawName.trim().replace(/\\/g, "/"));
	const dotIndex = base.lastIndexOf(".");
	const rawStem = dotIndex > 0 ? base.slice(0, dotIndex) : base;
	const rawExt = dotIndex > 0 ? base.slice(dotIndex + 1).toLowerCase() : (inferExtensionFromMime(mimeType) ?? "");
	const mime = ASSET_MIME_TYPES[rawExt];
	if (!rawExt || !mime) {
		const supported = Object.keys(ASSET_MIME_TYPES)
			.map((ext) => `.${ext}`)
			.join(", ");
		throw new RecordRefusedError(`Unsupported asset type. Supported extensions are: ${supported}.`);
	}
	const sanitizedStem = rawStem
		.replace(/[^A-Za-z0-9._-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^[._-]+|[._-]+$/g, "");
	return {
		stem: sanitizedStem || "image",
		ext: rawExt,
		mime,
	};
}

function assertSafeSvg(bytes: Uint8Array): void {
	let source: string;
	try {
		source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		throw new RecordRefusedError("SVG asset must be valid UTF-8 text.");
	}
	if (
		/<\s*(?:script|foreignObject|iframe|object|embed)\b/i.test(source) ||
		/\bon[a-z]+\s*=/i.test(source) ||
		/\b(?:javascript|vbscript)\s*:/i.test(source) ||
		/\bdata\s*:\s*text\/html/i.test(source)
	) {
		throw new RecordRefusedError("SVG asset contains active script or embedded HTML content and was refused.");
	}
}

function buildAssetMarkdown(filename: string, stem: string, ext: string): string {
	const relativePath = `assets/${filename}`;
	const encodedPath = relativePath
		.split("/")
		.map((part) => encodeURIComponent(part))
		.join("/");
	if (!IMAGE_EXTENSIONS.has(ext)) {
		return `[${filename}](${encodedPath})`;
	}
	const alt = stem.replace(/[-_]+/g, " ").trim() || "image";
	return `![${alt}](${encodedPath})`;
}

async function tryClaimOrDeduplicate(
	assetsDir: string,
	filename: string,
	bytes: Uint8Array,
	incomingHash: string,
): Promise<"written" | "deduplicated" | "collision"> {
	const root = await assetSourceRoot(dirname(assetsDir));
	if (!root || basename(assetsDir) !== "assets") throw new RecordRefusedError("Invalid asset directory.");
	const targetPath = join(root, filename);
	try {
		await writeFile(targetPath, bytes, { flag: "wx" });
		return "written";
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
	}
	const existing = await sourceAsset(root, filename);
	if (!existing)
		throw new RecordRefusedError("Cannot deduplicate an asset outside the asset directory or through an invalid link.");
	const existingBytes = await readFile(existing);
	if (sha256Hex(existingBytes) === incomingHash) {
		return "deduplicated";
	}
	return "collision";
}

export async function writeAssetToDirectory(assetsDir: string, input: AssetSaveInput): Promise<SavedAsset> {
	if (!input || !(input.bytes instanceof Uint8Array) || input.bytes.byteLength === 0) {
		throw new RecordRefusedError("Asset content cannot be empty.");
	}
	if (input.bytes.byteLength > MAX_ASSET_BYTES) {
		throw new RecordRefusedError(`Asset exceeds maximum size of ${Math.floor(MAX_ASSET_BYTES / (1024 * 1024))} MB.`);
	}
	if (typeof input.filename !== "string" || !input.filename.trim()) {
		throw new RecordRefusedError("Asset filename is required.");
	}

	const { stem, ext, mime } = parseAssetFilename(input.filename, input.mimeType);
	if (ext === "svg") assertSafeSvg(input.bytes);

	await mkdir(assetsDir, { recursive: true });
	const hash = sha256Hex(input.bytes);

	let filename = `${stem}.${ext}`;
	let outcome = await tryClaimOrDeduplicate(assetsDir, filename, input.bytes, hash);

	if (outcome === "collision") {
		let hashLen = 8;
		while (outcome === "collision" && hashLen <= hash.length) {
			filename = `${stem}-${hash.slice(0, hashLen)}.${ext}`;
			outcome = await tryClaimOrDeduplicate(assetsDir, filename, input.bytes, hash);
			hashLen += 4;
		}
		if (outcome === "collision") {
			throw new RecordRefusedError(`Could not store asset ${filename} without overwriting an existing file.`);
		}
	}

	return {
		filename,
		relativePath: `assets/${filename}`,
		absolutePath: join(assetsDir, filename),
		mimeType: mime,
		size: input.bytes.byteLength,
		markdown: buildAssetMarkdown(filename, stem, ext),
		deduplicated: outcome === "deduplicated",
	};
}

export function isAssetName(name: string): boolean {
	if (name.includes("\\") || name.includes(":") || name.includes("\0")) return false;
	return name.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

// Trust the configured DevKit directory, but never a redirected assets directory.
export async function assetSourceRoot(devkitDir: string): Promise<string | undefined> {
	const root = join(await realpath(devkitDir), "assets");
	try {
		return (await lstat(root)).isDirectory() ? root : undefined;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
}

export async function sourceAsset(root: string, name: string): Promise<string | undefined> {
	if (!isAssetName(name)) return undefined;
	const source = await realpath(join(root, name)).catch(() => undefined);
	if (!source || !isWithin(root, source)) return undefined;
	return (await stat(source)).isFile() ? source : undefined;
}

function normalizeAssetUrlTarget(rawUrl: string): string | null {
	const trimmed = rawUrl.trim();
	if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("//")) return null;
	const withoutHashOrQuery = trimmed.split(/[?#]/, 1)[0] ?? "";
	let decoded = withoutHashOrQuery;
	try {
		decoded = decodeURIComponent(withoutHashOrQuery);
	} catch {
		// Keep raw path when percent-encoding is malformed.
	}
	const forward = decoded.replace(/\\/g, "/").replace(/^(?:\/|\.\.?\/)+/, "");
	if (!forward.startsWith("assets/")) return null;
	const subPath = forward.slice("assets/".length);
	if (!subPath || subPath.includes("/") || subPath === "." || subPath === "..") return null;
	return subPath;
}

function collectAstAssetTargets(node: MarkdownNode, collected: Set<string>): void {
	if (node.type === "code" || node.type === "inlineCode") return;
	if ((node.type === "image" || node.type === "link" || node.type === "definition") && "url" in node) {
		const filename = normalizeAssetUrlTarget(node.url);
		if (filename) collected.add(filename);
	}
	if (node.type === "html") {
		for (const match of node.value.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
			const filename = normalizeAssetUrlTarget(match[1] ?? "");
			if (filename) collected.add(filename);
		}
	}
	if ("children" in node && Array.isArray(node.children)) {
		for (const child of node.children) {
			collectAstAssetTargets(child as MarkdownNode, collected);
		}
	}
}

export function extractReferencedAssetFilenames(markdown: string): string[] {
	if (!markdown.trim()) return [];
	const collected = new Set<string>();
	try {
		const tree = fromMarkdown(markdown);
		collectAstAssetTargets(tree, collected);
	} catch {
		for (const match of markdown.matchAll(/assets\/([A-Za-z0-9._%-]+)/g)) {
			const filename = normalizeAssetUrlTarget(`assets/${match[1] ?? ""}`);
			if (filename) collected.add(filename);
		}
	}
	return [...collected];
}

export function rewriteAssetFilenameReferences(markdown: string, renamed: ReadonlyMap<string, string>): string {
	if (renamed.size === 0) return markdown;
	let updated = markdown;
	for (const [oldFilename, newFilename] of renamed) {
		if (oldFilename === newFilename) continue;
		const escapedOld = oldFilename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const encodedOld = encodeURIComponent(oldFilename).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		updated = updated.replace(
			new RegExp(`(assets\\/)(?:${escapedOld}|${encodedOld})(?=[)"'\\s?#]|$)`, "g"),
			`$1${encodeURIComponent(newFilename)}`,
		);
	}
	return updated;
}
