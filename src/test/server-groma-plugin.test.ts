import { expect, it, spyOn } from "bun:test";
import { join } from "node:path";
import { architectureWorkSource } from "../core/architecture-work.ts";
import { GromaPluginHost } from "../server/groma-plugin.ts";
import { BrowserProject } from "../server/project.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "./test-utils.ts";

it("mounts the embedded router, reads tasks and releases it on stop", async () => {
	const dir = await createTestDirOutsideRepository("architecture");
	const project = new BrowserProject(dir);
	const host = new GromaPluginHost(dir, () => [project]);
	const request = (path: string, init?: RequestInit) =>
		host.handleRequest(new Request(`http://localhost/plugins/groma${path}`, init));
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
		expect((await request("/ready")).status).toBe(204);
		const html = await (await request("/?embed=devkit&theme=devkit-dark")).text();
		expect(html).toContain('data-embed="devkit"');
		expect(html).toContain("devkit-dark");
		const world = await request("/world.json");
		expect(world.headers.get("content-type")).toContain("json");
		expect((await host.getStatus()).running).toBe(true);
		const reader = (await request("/events")).body?.getReader();
		if (!reader) throw new Error("Missing event stream");
		try {
			let text = "";
			while (!text.includes("Linked work")) {
				const { value, done } = await reader.read();
				if (done) throw new Error("No work event");
				text += new TextDecoder().decode(value);
			}
			expect(text).toContain("event: work");
		} finally {
			await reader.cancel();
		}
		const decisions = spyOn(project.core, "listDecisions");
		const drafts = spyOn(project.core.filesystem, "listDrafts");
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
