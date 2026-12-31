import type { BrowserSnapshot } from "./browser-snapshot.ts";

interface Manifest {
	revision: string;
	files: Record<string, string>;
	required: string[];
	map?: string;
}

async function hash(bytes: ArrayBuffer) {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function matchesPublishedMap(snapshot: BrowserSnapshot, world: string | undefined | null) {
	if (!snapshot.revision) return true;
	if (!world || !snapshot.architectureDigest) return false;
	try {
		const data = JSON.parse(world);
		return (
			data.delivery?.kind === "published" &&
			data.revision?.id === snapshot.revision &&
			(await hash(new TextEncoder().encode(JSON.stringify(data)).buffer)) === snapshot.architectureDigest
		);
	} catch {
		return false;
	}
}

async function read(url: string, signal: AbortSignal) {
	const response = await fetch(url, {
		signal,
		cache: url === "./publication.json" ? "no-store" : "reload",
		redirect: "error",
		credentials: "omit",
	});
	if (!response.ok) throw new Error("Publication unavailable");
	return response;
}

/** A changed pointer is only a candidate. Keep the current UI on a stale edge or incomplete deployment. */
export async function nextPublication(current: string, address: URL, signal: AbortSignal) {
	const { revision, files, required, map }: Manifest = await (await read("./publication.json", signal)).json();
	if (revision === current || !/^[a-f0-9]{40}$/.test(revision)) return;
	if (map && !/^(?:\.\.?\/)*(?:[a-zA-Z0-9_-]+\/)+$/.test(map)) return;
	const retry = address.searchParams.get("published") === revision;
	if (retry && address.searchParams.has("retry")) return;
	const next = new URL(address);
	next.searchParams.set("published", revision);
	if (retry) next.searchParams.set("retry", "1");
	else next.searchParams.delete("retry");
	const verified = async (path: string) => {
		const local = map && path.startsWith(map) ? path.slice(map.length) : path;
		if (!local || local.split("/").some((part) => !part || part === "." || part === ".." || /[:\\]/.test(part)))
			throw new Error("Unsafe publication asset");
		const assetPath = path.split("/").map(encodeURIComponent).join("/");
		const versioned = path.startsWith("assets/") || (map && path.startsWith(map));
		const url =
			path === "index.html"
				? next.pathname + next.search
				: `./${assetPath}${versioned ? `?published=${revision}` : ""}`;
		const bytes = await (await read(url, signal)).arrayBuffer();
		if ((await hash(bytes)) !== files[path]) throw new Error("Incomplete publication");
		return bytes;
	};
	const html = new TextDecoder().decode(await verified("index.html"));
	const json = html.match(/id="devkit-snapshot">(.*?)<\/script>/s)?.[1];
	if (!json) return;
	const snapshot: BrowserSnapshot = JSON.parse(json);
	if (
		snapshot.revision !== revision ||
		snapshot.architectureMap?.replace(/\/?$/, "/") !== map ||
		!snapshot.workspace?.projects.every((project) => project.snapshot.revision === revision)
	)
		return;
	if (!required.includes("index.html") || !required.some((name) => name.endsWith(".js"))) return;
	if (map && (!required.includes(map + "index.html") || !required.includes(map + "render.js"))) return;
	const pending = required.filter((path) => path !== "index.html");
	for (let i = 0; i < pending.length; i += 6) await Promise.all(pending.slice(i, i + 6).map(verified));
	return next;
}

/** One non-overlapping check per visible Browser, regardless of project changes or map mounts. */
export function watchPublication(revision: string) {
	if (!/^https?:$/.test(location.protocol)) return;
	async function check() {
		if (document.hidden) return;
		try {
			const next = await nextPublication(revision, new URL(location.href), AbortSignal.timeout(15000));
			if (next) {
				next.hash = location.hash;
				location.replace(next);
			}
		} catch {
			// A later check retries the complete publication, never an individual section.
		}
	}
	async function poll() {
		await check();
		setTimeout(poll, 60000);
	}
	if (new URL(location.href).searchParams.get("published") === revision) setTimeout(poll, 60000);
	else void poll();
}
