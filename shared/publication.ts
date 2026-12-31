import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const manifestName = "publication.json";

function digest(bytes: string | Buffer) {
	return createHash("sha256").update(bytes).digest("hex");
}

export function readMapSnapshot(directory: string) {
	const script = readFileSync(join(directory, "snapshot.js"), "utf8").trimEnd();
	const prefix = 'globalThis.dispatchEvent(new CustomEvent("groma:published", { detail: ';
	const suffix = " }));";
	if (!script.startsWith(prefix) || !script.endsWith(suffix))
		throw new Error("Expected a published Architecture snapshot.");
	return JSON.parse(script.slice(prefix.length, -suffix.length));
}

function embeddedJson(html: string, id: string) {
	const json = html.split(`id="${id}">`)[1]?.split("</script>")[0];
	if (!json) throw new Error(`Missing ${id} in publication`);
	return JSON.parse(json);
}

async function collectFiles(directory: string, prefix: string, files: Record<string, string>) {
	await Promise.all(
		readdirSync(directory, { withFileTypes: true }).map(async (entry) => {
			if (!prefix && entry.name === manifestName && entry.isFile()) return;
			if (entry.name.startsWith(".") || entry.name.includes("\\")) throw new Error("Unexpected publication file");
			const path = join(directory, entry.name);
			const key = prefix + entry.name;
			if (entry.isDirectory()) await collectFiles(path, `${key}/`, files);
			else if (entry.isFile()) files[key] = digest(await readFile(path));
			else throw new Error("Cannot publish links or special files");
		}),
	);
}

export function validateMap(directory: string, revision: string, allowed: ReadonlySet<string> = new Set()) {
	const snapshot = readMapSnapshot(directory);
	const world = embeddedJson(readFileSync(join(directory, "index.html"), "utf8"), "world");
	if (
		snapshot.revision?.id !== revision ||
		snapshot.delivery?.kind !== "published" ||
		snapshot.delivery.views?.length !== 1 ||
		snapshot.delivery.views[0]?.payload?.revision?.id !== revision ||
		JSON.stringify(snapshot) !== JSON.stringify(world)
	)
		throw new Error("Architecture revision or boot snapshot mismatch");
	const keys = new Set<string>();
	for (const element of world.world?.elements ?? []) {
		if (element.projectKey) keys.add(element.projectKey);
		if (element.projectKey && !allowed.has(element.projectKey))
			throw new Error("Unpublished project in Architecture map");
	}
	return { digest: digest(JSON.stringify(world)), keys };
}

/** A pinned publication owns a dedicated output folder. Never replace unrelated or locally edited files. */
export async function checkPublicationDirectory(directory: string) {
	if (!readdirSync(directory).length) return;
	const previous = JSON.parse(await readFile(join(directory, manifestName), "utf8"));
	const files: Record<string, string> = {};
	await collectFiles(directory, "", files);
	if (!previous.files?.["index.html"] || Object.entries(files).some(([name, hash]) => previous.files[name] !== hash))
		throw new Error("Use an empty directory or an unmodified DevKit publication");
}

/** The Browser CLI seals the artifact. Pages independently rebuilds the inventory before storing it. */
export async function publicationManifest(directory: string, revision: string) {
	const html = readFileSync(join(directory, "index.html"), "utf8");
	const snapshot = embeddedJson(html, "devkit-snapshot");
	if (
		!/^[a-f0-9]{40}$/.test(revision) ||
		snapshot.revision !== revision ||
		!snapshot.workspace?.projects.every(
			(entry: { snapshot: { revision: string } }) => entry.snapshot.revision === revision,
		)
	)
		throw new Error("Browser workspace revision mismatch");
	const files: Record<string, string> = {};
	await collectFiles(directory, "", files);
	const assets = Array.from(html.matchAll(/(?:src|href)="\.\/([^"]+)"/g), (match) => match[1] as string);
	if (!assets.some((name) => name.endsWith(".js")) || assets.some((name) => !files[name]))
		throw new Error("Missing Browser assets");
	const map = snapshot.architectureMap?.replace(/\/?$/, "/");
	if (map) {
		if (!/^(?:\.\.?\/)*(?:[a-zA-Z0-9_-]+\/)+$/.test(map)) throw new Error("Unsafe Architecture URL");
		const path = join(directory, map);
		if (
			validateMap(path, revision, new Set(snapshot.workspace.projects.map((project: { id: string }) => project.id)))
				.digest !== snapshot.architectureDigest
		)
			throw new Error("Architecture content changed");
		await collectFiles(path, map, files);
		if (!files[map + "render.js"] || !files[map + "version.js"]) throw new Error("Missing Architecture assets");
	}
	const required = Object.keys(files)
		.filter(
			(name) =>
				name === "index.html" ||
				assets.includes(name) ||
				name.startsWith("assets/") ||
				(map && (name === map + "index.html" || name === map + "render.js" || name.startsWith(map + "assets/"))),
		)
		.sort();
	return {
		revision,
		map,
		required,
		files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
	};
}
