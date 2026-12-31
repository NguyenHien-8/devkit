import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { DevKitServer } from "../../src/app/api/index.ts";
import { Core } from "../../src/app/devkit.ts";
import { taskRevision } from "../../src/features/tasks/domain/task-fields.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createTestDirOutsideRepository, initializeFilesystemTestProject, safeCleanup } from "../support/test-utils.ts";

let root: string;
let core: Core;
let server: DevKitServer;
let origin: string;

beforeEach(async () => {
	root = await createTestDirOutsideRepository("server-toggle-checkbox");
	await mkdir(root, { recursive: true });
	core = new Core(root);
	await initializeFilesystemTestProject(core, "Toggle Checkboxes");
	server = new DevKitServer(root);
	await server.start(0, false);
	origin = `http://127.0.0.1:${server.getPort()}`;
});

afterEach(async () => {
	await server?.stop();
	core?.disposeSearchService();
	core?.disposeContentStore();
	await safeCleanup(root);
});

async function postJson(path: string, body: unknown) {
	return fetch(`${origin}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("atomic Markdown checkbox toggle endpoints", () => {
	it("toggles task fields atomically, advances revision, and refuses stale revisions", async () => {
		const created = await core.createTaskFromInput({
			title: "Checklist task",
			description: "- [ ] First\n- [ ] Second",
			implementationPlan: "- [ ] Step one",
			implementationNotes: "<!-- note -->\n- [ ] Note item",
			finalSummary: "- [x] Done item",
		});

		const initialRev = taskRevision(created.task);
		const res1 = await postJson(`/api/tasks/${created.task.id}/toggle-checkbox`, {
			field: "implementationPlan",
			index: 0,
			checked: true,
			expectedRevision: initialRev,
		});
		expect(res1.status).toBe(200);
		const updated1 = await res1.json();
		expect(updated1.implementationPlan).toBe("- [x] Step one");
		expect(updated1.revision).not.toBe(initialRev);

		// Old revision must be rejected without modifying the file.
		const stale = await postJson(`/api/tasks/${created.task.id}/toggle-checkbox`, {
			field: "description",
			index: 0,
			checked: true,
			expectedRevision: initialRev,
		});
		expect(stale.status).toBe(409);

		// Subsequent toggle with latest revision succeeds and keeps HTML comment intact.
		const res2 = await postJson(`/api/tasks/${created.task.id}/toggle-checkbox`, {
			field: "implementationNotes",
			index: 0,
			checked: true,
			expectedRevision: updated1.revision,
		});
		expect(res2.status).toBe(200);
		const updated2 = await res2.json();
		expect(updated2.implementationNotes).toBe("<!-- note -->\n- [x] Note item");
	});

	it("toggles draft checkboxes and rejects invalid fields or indices", async () => {
		const draft = await core.createTaskFromInput({
			title: "Checklist draft",
			status: "Draft",
			description: "- [ ] Draft step",
		});
		const draftRev = taskRevision(draft.task);

		const badField = await postJson(`/api/tasks/${draft.task.id}/toggle-checkbox`, {
			field: "title",
			index: 0,
			checked: true,
			expectedRevision: draftRev,
		});
		expect(badField.status).toBe(400);

		const ok = await postJson(`/api/tasks/${draft.task.id}/toggle-checkbox`, {
			field: "description",
			index: 0,
			checked: true,
			expectedRevision: draftRev,
		});
		expect(ok.status).toBe(200);
		const updated = await ok.json();
		expect(updated.description).toBe("- [x] Draft step");
		expect(updated.revision).not.toBe(draftRev);
	});

	it("toggles managed docs and plain doc files atomically with revision checks", async () => {
		const doc = await core.createDocumentFromInput({
			title: "Guide",
			content: "Intro\n\n- [ ] Managed A\n- [ ] Managed B",
		});
		const docRes = await postJson(`/api/docs/${doc.id}/toggle-checkbox`, {
			index: 1,
			checked: true,
			expectedRevision: doc.revision,
		});
		expect(docRes.status).toBe(200);
		const docUpdated = await docRes.json();
		expect(docUpdated.rawContent).toBe("Intro\n\n- [ ] Managed A\n- [x] Managed B");

		const docStale = await postJson(`/api/docs/${doc.id}/toggle-checkbox`, {
			index: 0,
			checked: true,
			expectedRevision: doc.revision,
		});
		expect(docStale.status).toBe(409);

		const plainPath = join(core.fs.docsDir, "notes.md");
		await writeFile(plainPath, "# Notes\n\n- [ ] Plain item\n", "utf8");
		const loaded = await core.getDocument("notes.md", "file");
		expect(loaded).not.toBeNull();
		const plainRes = await postJson(`/api/document-files/toggle-checkbox?path=${encodeURIComponent("notes.md")}`, {
			index: 0,
			checked: true,
			expectedRevision: loaded?.revision,
		});
		expect(plainRes.status).toBe(200);
		expect(await readFile(plainPath, "utf8")).toBe("# Notes\n\n- [x] Plain item\n");
	});

	it("changes only the requested byte in a BOM and CRLF document, even with metadata and comments", async () => {
		const path = join(core.fs.docsDir, "mixed.md");
		const source =
			"\uFEFF---\r\ntitle: Custom # keep\r\n---\r\n<!-- - [ ] hidden -->\r\n- [X] Done  \r\n- [ ] Next\r\n";
		await writeFile(path, source);
		const loaded = await core.getDocument("mixed.md", "file");
		const url = "/api/document-files/toggle-checkbox?path=mixed.md";
		expect((await postJson(url, { index: 1, checked: true })).status).toBe(400);
		const response = await postJson(url, { index: 1, checked: true, expectedRevision: loaded?.revision });
		expect(response.status).toBe(200);
		expect(await readFile(path)).toEqual(Buffer.from(source.replace("[ ] Next", "[x] Next")));
	});

	it("requires the displayed revision and accepts only one competing task edit", async () => {
		const { task } = await core.createTaskFromInput({ title: "Race", description: "- [ ] A\n- [ ] B" });
		const url = `/api/tasks/${task.id}/toggle-checkbox`;
		const input = { field: "description", index: 0, checked: true };
		expect((await postJson(url, input)).status).toBe(400);
		const expectedRevision = taskRevision(task);
		const responses = await Promise.all([0, 1].map((index) => postJson(url, { ...input, index, expectedRevision })));
		expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
		const winner = responses[0]?.ok ? "- [x] A\n- [ ] B" : "- [ ] A\n- [x] B";
		expect((await core.fs.loadTask(task.id))?.description).toBe(winner);
	});

	it("rejects a stale Browser click after a CLI edit and an agent restore, and rejects the stale CLI revision too", async () => {
		const { task } = await core.createTaskFromInput({
			title: "Shared edits",
			description: "- [ ] A",
			finalSummary: "- [x] Done",
		});
		const read = async () => (await fetch(`${origin}/api/task/${task.id}`)).json();
		const initial = await read();
		await $`bun ${getTestCliPath()} task edit ${task.id} -t "Changed title" --revision ${initial.revision}`
			.cwd(root)
			.quiet();
		const changed = await read();
		expect(changed.title).toBe("Changed title");
		await core.updateTaskFromInput(task.id, { title: task.title, expectedRevision: changed.revision }, false);
		const url = `/api/tasks/${task.id}/toggle-checkbox`;
		const payload = { field: "finalSummary", index: 0, checked: false };
		expect((await postJson(url, { ...payload, expectedRevision: initial.revision })).status).toBe(409);
		const restored = await read();
		expect(restored.finalSummary).toBe("- [x] Done");
		const response = await postJson(url, { ...payload, expectedRevision: restored.revision });
		expect(response.status).toBe(200);
		expect((await response.json()).finalSummary).toBe("- [ ] Done");
		const stale = await $`bun ${getTestCliPath()} task edit ${task.id} -t "Outdated" --revision ${restored.revision}`
			.cwd(root)
			.quiet()
			.nothrow();
		expect(stale.exitCode).toBe(1);
		expect(stale.stderr.toString()).toContain("changed since it was read");
		expect((await read()).title).toBe(task.title);
	});
});
