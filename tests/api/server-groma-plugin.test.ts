import { expect, it, spyOn } from "bun:test";
import { join } from "node:path";
import { BrowserProject } from "../../src/app/api/project.ts";
import { GromaPluginHost } from "../../src/features/architecture/api/groma-plugin.ts";
import { architectureWorkSource } from "../../src/features/architecture/services/architecture-work.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "../support/test-utils.ts";

it("mounts the embedded router, reads tasks and releases it on stop", async () => {
	const dir = await createTestDirOutsideRepository("architecture");
	const project = new BrowserProject(dir);
	const host = new GromaPluginHost(dir, () => [project]);
	const waiting: string[] = [];
	const request = (path: string, init?: RequestInit) =>
		host.handleRequest(new Request(`http://localhost/plugins/groma${path}`, init), (req) => {
			waiting.push(new URL(req.url).pathname);
		});
	try {
		await initializeFilesystemTestProject(project.core, "Sample");
		const { task } = await project.core.createTaskFromInput({
			title: "Linked work",
			description: "Architecture context",
		});
		expect((await request("//other.invalid")).status).toBe(400);
		expect((await host.getStatus()).running).toBe(false);
		await Bun.write(join(dir, "groma/index.md"), '---\nokf_version: "0.3"\n---\n');
		await Bun.write(
			join(dir, "groma/project.md"),
			"---\ntype: Groma Project\ntitle: Sample\ngroma:\n  profile: architecture\n---\nSample architecture\n",
		);
		await Bun.write(join(dir, "groma/config.json"), '{"scanners":[]}');
		expect((await request("/ready?embed=devkit")).status).toBe(204);
		expect(waiting).toEqual(["/plugins/groma/ready"]);
		await (await request("/startup-events")).body?.cancel();
		const html = await (await request("/?embed=devkit&theme=devkit-dark")).text();
		expect(html).toContain('data-embed="devkit"');
		expect(html).toContain("devkit-dark");
		const world = await request("/world.json", { headers: { Accept: "text/event-stream" } });
		expect(world.headers.get("content-type")).toContain("json");
		expect((await host.getStatus()).running).toBe(true);
		const reader = (await request("/events")).body?.getReader();
		if (!reader) throw new Error("Missing event stream");
		try {
			// The initial world may already include the task. Check the separate work frame,
			// even when the transport splits or coalesces SSE events.
			const decoder = new TextDecoder();
			let buffer = "";
			let work: string | undefined;
			while (work === undefined) {
				const { value, done } = await reader.read();
				if (done) throw new Error("No work event");
				buffer += decoder.decode(value, { stream: true });
				const frames = buffer.split("\n\n");
				buffer = frames.pop() ?? "";
				work = frames.find((frame) => frame.startsWith("event: work\ndata: "));
			}
			expect(work).toContain("Linked work");
		} finally {
			await reader.cancel();
		}
		expect(waiting).toEqual(["/plugins/groma/ready", "/plugins/groma/startup-events", "/plugins/groma/events"]);
		const decisions = spyOn(project.core, "listDecisions");
		const drafts = spyOn(project.core.fs, "listDrafts");
		const branch = spyOn(project.core.git, "getCurrentBranch");
		const snapshot = await architectureWorkSource(project.core).read();
		expect(decisions).not.toHaveBeenCalled();
		expect(drafts).not.toHaveBeenCalled();
		expect(branch).not.toHaveBeenCalled();
		expect(snapshot.items.map((item) => item.id)).toEqual([task.id]);
		const details = await request(`/task.json?task=${task.id}`);
		expect(await details.text()).toContain("Architecture context");
	} finally {
		await host.stop();
		await safeCleanup(dir);
	}
	expect((await host.getStatus()).running).toBe(false);
});

async function setupScanner(root: string, delayMs = 0) {
	const dir = join(root, "scanner");
	const scanner = { id: "fixture", entry: "./index.ts", include: ["**/*.fixture"] };
	await Bun.write(join(dir, "package.json"), JSON.stringify({ name: "fixture", version: "1.0.0", groma: { scanner } }));
	await Bun.write(
		join(dir, "index.ts"),
		`export default {
			id: "fixture",
			async scan(root) {
				if (${delayMs}) await Bun.sleep(${delayMs});
				await Bun.write(root + "/called", "yes");
			}
		}`,
	);
	await Bun.write(join(root, "sample.fixture"), "sample");
	await Bun.write(join(root, "groma/index.md"), '---\nokf_version: "0.3"\n---\n');
	await Bun.write(
		join(root, "groma/project.md"),
		"---\ntype: Groma Project\ntitle: Test\ngroma:\n  profile: architecture\n---\nSample architecture.\n",
	);
	const config = JSON.stringify({ scanners: [{ id: "fixture", source: dir, include: scanner.include }] });
	await Bun.write(join(root, "groma/config.json"), config);
	return config;
}

for (const mode of ["default", "disabled", "unregistered"]) {
	it(`opens Architecture with session themes and respects initial scan access (${mode})`, async () => {
		const root = await createTestDirOutsideRepository("initial-map");
		const project = new BrowserProject(root);
		const themeFiles = ["violet", "sky"].map((id) => join(root, `${id}.theme.json`));
		const host = new GromaPluginHost(root, () => (mode === "unregistered" ? [] : [project]), undefined, {
			themeFiles,
			...(mode === "disabled" ? { scan: false } : {}),
		});
		try {
			await initializeFilesystemTestProject(project.core, "Example");
			const git = Bun.spawn(["git", "init", "--quiet", root]);
			expect(await git.exited).toBe(0);
			const config = await setupScanner(root);
			const { bundledTheme } = await import("../../engines/groma/src/features/settings/themes/bundled.ts");
			for (const path of themeFiles)
				await Bun.write(
					path,
					JSON.stringify({ title: "Test", scheme: "dark", chromeOpacity: 0.8, palette: bundledTheme("dark")?.palette }),
				);
			const request = (path: string) => host.handleRequest(new Request(`http://localhost/plugins/groma/${path}`));
			const ready = await request("ready");
			if (mode === "unregistered") {
				expect(ready.status).toBe(403);
				expect((await request("world.json")).status).toBe(403);
				expect(await Bun.file(join(root, "called")).exists()).toBe(false);
				return;
			}
			expect(ready.status).toBe(204);
			if (mode === "disabled") {
				expect((await request("plugin-settings?updates")).status).toBe(403);
				expect((await request("code.json?element=test")).status).toBe(403);
				await Bun.write(join(root, "sample.fixture"), "changed");
				await Bun.sleep(500);
			}
			const html = await (await request("?embed=devkit&theme=sky")).text();
			expect(html).toContain('data-theme="sky"');
			expect(html).toContain('[data-theme="violet"]');
			expect(await Bun.file(join(root, "called")).exists()).toBe(false);
			expect(html.includes('id="scan-open"')).toBe(mode === "default");
			const scan = await host.handleRequest(
				new Request("http://localhost/plugins/groma/scan", {
					method: "POST",
					body: JSON.stringify({ action: "scan" }),
				}),
			);
			expect(scan.status).toBe(mode === "default" ? 200 : 403);
			expect(await Bun.file(join(root, "called")).exists()).toBe(mode === "default");
			expect(await Bun.file(join(root, "groma/config.json")).text()).toBe(config);
		} finally {
			await host.stop();
			await safeCleanup(root);
		}
	});
}

it("keeps the Browser request connected while an explicit scan outlasts the HTTP idle timeout", async () => {
	const root = await createTestDirOutsideRepository("slow-architecture");
	const project = new BrowserProject(root);
	const host = new GromaPluginHost(root, () => [project]);
	host.basePath = "/plugins/groma/session-test";
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		idleTimeout: 1,
		fetch: (req, server) => host.handleRequest(req, (request) => server.timeout(request, 0)),
	});
	try {
		await initializeFilesystemTestProject(project.core, "Slow scan");
		expect(await Bun.spawn(["git", "init", "--quiet", root]).exited).toBe(0);
		await setupScanner(root, 2600);
		const base = `http://127.0.0.1:${server.port}${host.basePath}/`;
		const startup = await (await fetch(base)).text();
		expect(startup).toContain('aria-busy="true"');
		const header = startup.match(/<header>([\s\S]*?)<\/header>/)?.[1];
		expect(header).toContain('aria-label="DevKit"');
		expect(header).not.toMatch(/header-project|class="version"/);
		const ready = await fetch(`${base}ready`, { keepalive: false });
		expect(ready.status).toBe(204);
		expect(await Bun.file(join(root, "called")).exists()).toBe(false);
		const scan = await fetch(`${base}scan`, { method: "POST", body: JSON.stringify({ action: "scan" }) });
		expect(scan.status).toBe(200);
		expect(await Bun.file(join(root, "called")).text()).toBe("yes");
		const world = await fetch(`${base}world.json`);
		expect(world.status).toBe(200);
		expect(world.headers.get("content-type")).toContain("json");
	} finally {
		await server.stop(true);
		await host.stop();
		await safeCleanup(root);
	}
});

it("keeps mounted project startup connected and limits timeout exemptions to startup and stream routes", async () => {
	const root = await createTestDirOutsideRepository("architecture-mount");
	const path = join(root, "shop");
	const project = new BrowserProject(path, "shop");
	const host = new GromaPluginHost(
		root,
		() => [project],
		() => [{ id: "shop", path, hasGroma: true }],
		{ scan: false },
	);
	try {
		await initializeFilesystemTestProject(project.core, "Shop");
		await setupScanner(path);
		const { mountKey } = await host.getStatus({ projectId: "shop" });
		expect(mountKey).toBeDefined();
		const base = `http://localhost/plugins/groma/projects/${mountKey}/`;
		const waiting: string[] = [];
		const request = (url: string) =>
			host.handleRequest(new Request(new URL(url, base)), (req) => waiting.push(req.url));
		expect((await request("")).status).toBe(200);
		expect((await request("ready")).status).toBe(204);
		expect((await request("world.json")).status).toBe(200);
		expect(waiting).toEqual([base, `${base}ready`]);
	} finally {
		await host.stop();
		await safeCleanup(root);
	}
});
