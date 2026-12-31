import { expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { publishedArchitectureWork } from "../../src/features/architecture/services/architecture-snapshot.ts";
import { type BrowserSnapshot, projectSnapshot } from "../../src/features/export/web/lib/browser-snapshot.ts";
import { matchesPublishedMap, nextPublication } from "../../src/features/export/web/lib/publication.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { ApiClient } from "../../src/shared/web/lib/api.ts";

const digest = (content: string) => createHash("sha256").update(content).digest("hex");
const first = "a".repeat(40);
const second = "b".repeat(40);
const config = {
	projectName: "Reviewer",
	statuses: ["Open"],
	labels: [],
	dataVersion: DEVKIT_DATA_VERSION,
	dateFormat: "yyyy-mm-dd",
} as const;

it("checks the pointer once, rejects torn releases and preserves the route without reloading on a stale response", async () => {
	const original = globalThis.fetch;
	const address = new URL("https://example.org/devkit/devkit/?theme=dark#/projects/app/tasks/1");
	const map = "../architecture/auto/";
	const world = JSON.stringify({ revision: { id: second }, delivery: { kind: "published" } });
	const publication: BrowserSnapshot = {
		version: "1.1.0",
		revision: second,
		config: { ...config, statuses: ["Open"], labels: [] },
		workspace: { projects: [] },
		architectureMap: map,
		architectureDigest: digest(world),
	};
	const html = `<script src="./app.js"></script><script id="devkit-snapshot">${JSON.stringify(publication)}</script>`;
	const assets: Record<string, string> = {
		"index.html": html,
		"app.js": "app",
		"assets/projects/app/image.png": "image",
		[map + "index.html"]: world,
		[map + "render.js"]: "map",
	};
	const manifest = {
		revision: first,
		map,
		required: Object.keys(assets),
		files: Object.fromEntries(Object.entries(assets).map(([path, content]) => [path, digest(content)])),
	};
	let requests = 0;
	globalThis.fetch = (async (url) => {
		requests++;
		if (url === "./publication.json") return Response.json(manifest);
		const path = String(url).startsWith("/devkit/devkit/") ? "index.html" : (String(url).slice(2).split("?")[0] ?? "");
		return new Response(assets[path] ?? "", { status: path in assets ? 200 : 404 });
	}) as typeof fetch;
	const check = (url = address) => nextPublication(first, url, new AbortController().signal);
	try {
		expect(await check()).toBeUndefined();
		expect(requests).toBe(1);
		manifest.revision = second;
		assets["index.html"] = "stale";
		await expect(check()).rejects.toThrow(/Incomplete/);
		assets["index.html"] = html;
		delete assets[map + "render.js"];
		await expect(check()).rejects.toThrow(/unavailable/);
		assets[map + "render.js"] = "map";
		delete assets["assets/projects/app/image.png"];
		await expect(check()).rejects.toThrow(/unavailable/);
		assets["assets/projects/app/image.png"] = "image";
		const next = await check();
		expect(next?.hash).toBe(address.hash);
		expect(next?.searchParams.get("theme")).toBe("dark");
		const retry = await check(next);
		expect(retry?.searchParams.get("retry")).toBe("1");
		expect(await check(retry)).toBeUndefined();
		expect(await matchesPublishedMap(publication, world)).toBe(true);
		expect(await matchesPublishedMap(publication, world.replace(second, first))).toBe(false);
		expect(await matchesPublishedMap(publication, "{}")).toBe(false);
	} finally {
		globalThis.fetch = original;
	}
});

it("rejects unpublished owners, mismatched children and live mutations even with published drafts", async () => {
	const child: BrowserSnapshot = {
		config: { ...config, statuses: [], labels: [] },
		version: "1.1.0",
		revision: second,
		drafts: [],
	};
	const publication = { ...child, workspace: { projects: [{ id: "app", snapshot: child }] } };
	expect(() => projectSnapshot(publication, "private")).toThrow();
	expect(() => projectSnapshot({ ...publication, revision: first }, "app")).toThrow();
	const client = new ApiClient({ projectId: "app" }, projectSnapshot(publication, "app"));
	expect(await client.fetchDrafts()).toEqual([]);
	await expect(client.promoteDraft("DRAFT-1")).rejects.toThrow(/unavailable/);
});

it("keeps duplicate task pins scoped to the projects present on the published map", async () => {
	const member = (name: string): BrowserSnapshot => ({
		config: { ...config, projectName: name, statuses: ["Open"], labels: [] },
		revision: second,
		version: "1.1.0",
		architectureMap: "../architecture/auto/",
		tasks: [
			{
				id: "TASK-1",
				title: name,
				createdDate: "2026-01-01",
				status: "Open",
				labels: [],
				assignee: [],
				dependencies: [],
				rawContent: "",
				references: ["api"],
			},
		],
	});
	const publication = {
		...member("Team"),
		workspace: {
			projects: [
				{ id: "app", snapshot: member("App") },
				{ id: "lib", snapshot: { ...member("Lib"), architectureMap: undefined } },
			],
		},
	};
	expect(publishedArchitectureWork(publication).items.map((item) => item.id)).toEqual(["root:TASK-1", "app:TASK-1"]);
	const client = new ApiClient({ projectId: "lib" }, projectSnapshot(publication, "lib"));
	expect((await client.fetchTask("TASK-1")).title).toBe("Lib");
});
