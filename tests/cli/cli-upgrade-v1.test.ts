import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { mkdir, readFile, rename, symlink, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { $ } from "bun";
import { upgradeV1Project } from "../../src/app/upgrade-v1.ts";
import { CLI_AGENT_NUDGE_VERSION } from "../../src/features/agent-instructions/guides/index.ts";
import { FileSystem } from "../../src/infrastructure/storage/operations.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createTestDirOutsideRepository, isWindows, safeCleanup } from "../support/test-utils.ts";

const oldBlock =
	"<!-- DEVKIT GUIDELINES START -->\n<!-- devkit-instructions-version: 1.57.4 -->\nOld\n<!-- DEVKIT GUIDELINES END -->\n";
const currentVersion = `<!-- devkit-instructions-version: ${CLI_AGENT_NUDGE_VERSION} -->`;
const config = "project_name: Receipts\nfilesystem_only: true\nstatuses: [Open, Released]\n";
const finished = "---\nid: TASK-2\ntitle: Shipped\nstatus: Released\ndependencies: [TASK-1]\n---\nSee [[TASK-1]].\n";

describe("DevKit 1.x first use", () => {
	let root: string;
	const file = (path: string) => join(root, path);
	const read = (path: string) => readFile(file(path), "utf8");
	const cli = (...args: string[]) => $`bun ${getTestCliPath()} ${args}`.cwd(root).quiet();

	beforeEach(async () => {
		root = await createTestDirOutsideRepository("upgrade-v1");
	});
	afterEach(async () => safeCleanup(root));

	it("turns categories and document tags into searchable labels before resolving a workspace", async () => {
		await Bun.write(file("AGENTS.md"), oldBlock);
		await Bun.write(
			file("devkit/config.yml"),
			`${config}projects: [Storefront, Checkout]\nlabels: [urgent]\ncustom: keep\n`,
		);
		const task = "devkit/tasks/task-1 - Receipt.md";
		const doc = "devkit/docs/finance/doc-1 - Payments.md";
		await Bun.write(
			file(task),
			"---\nid: TASK-1\ntitle: Receipt\nstatus: Open\nproject: Storefront\nlabels: [urgent]\n---\n",
		);
		await Bun.write(
			file("devkit/drafts/draft-1 - Draft.md"),
			"---\nid: DRAFT-1\ntitle: Draft\nstatus: Draft\nproject: Checkout\n---\n",
		);
		await Bun.write(
			file(doc),
			"---\r\nid: doc-1\r\ntitle: Payments\r\nlabels: [Prior, Finance]\r\ntags: [receipt, finance]\r\ncustom: 'keep'\r\n---\r\nSee [[TASK-1]].\r\n",
		);
		// A refused edit must not consume the upgrade or rewrite the record it promised to leave alone.
		const beforeEdit = await read(task);
		const refused = await cli("task", "edit", "1", "--label", "").nothrow();
		expect(refused.exitCode).toBe(1);
		expect(refused.stderr.toString()).toContain("--clear-labels");
		expect(await read(task)).toBe(beforeEdit);
		expect(await read("AGENTS.md")).toBe(oldBlock);

		const result = await cli("task", "list", "--labels", "Storefront", "--json");
		expect(result.json().tasks).toMatchObject([{ id: "TASK-1", labels: ["urgent", "Storefront"] }]);
		const drafts = await cli("draft", "list", "--json");
		expect(drafts.json().drafts).toMatchObject([{ id: "DRAFT-1", labels: ["Checkout"] }]);
		const docs = await cli("doc", "list", "--labels", "receipt", "--json");
		expect(docs.json().documents).toMatchObject([{ id: "doc-1", labels: ["Prior", "Finance", "receipt"] }]);
		expect(await read(doc)).toEndWith("custom: 'keep'\r\n---\r\nSee [[TASK-1]].\r\n");

		const upgradedConfig = await read("devkit/config.yml");
		expect(upgradedConfig).toContain("custom: keep");
		expect(Bun.YAML.parse(upgradedConfig)).toMatchObject({ devkit_data_version: "v2.2.0" });
		expect(await read("AGENTS.md")).toContain(currentVersion);

		await cli("task", "edit", "1", "--remove-label", "Storefront");
		const before = await Promise.all([read(doc), read(task)]);
		await unlink(file("AGENTS.md"));
		await cli("task", "list");
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
		expect(await Promise.all([read(doc), read(task)])).toEqual(before);
	});

	for (const version of ["", "devkit_data_version: 2\n", "devkit_data_version: v2.0.1\n"]) {
		it(`marks a project once even without record changes (${version.trim() || "versionless"})`, async () => {
			await Bun.write(file("devkit/config.yml"), config + version);
			await Bun.write(file("CLAUDE.md"), oldBlock);
			const archived = "devkit/archive/tasks/task-2 - Shipped.md";
			if (version) await Bun.write(file(archived), finished);

			await cli("task", "list", "--json");
			const updated = await read("devkit/config.yml");
			expect(Bun.YAML.parse(updated)).toMatchObject({ devkit_data_version: "v2.2.0" });
			if (version) expect(await read(archived)).toBe(finished);
			expect(await read("CLAUDE.md")).toContain(currentVersion);
			expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);

			await Bun.write(file("CLAUDE.md"), oldBlock);
			await cli("task", "list", "--plain");
			await cli("task", "list", "--json");
			await cli("task", "create", "Quiet command");
			expect(await read("CLAUDE.md")).toBe(oldBlock);
			expect(await read("devkit/config.yml")).toBe(updated);
		});
	}

	it("repairs only the exact HTML written by the 2.0.0 and 2.0.1 Mac builds", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		const generated = `# Project
<!-- DEVKIT GUIDELINES START -->
<!-- devkit-instructions-version: 2.0.0 -->
<h2>DevKit</h2>
<p>This project uses DevKit for tasks (plans, acceptance criteria, Q&amp;A), drafts, milestones, docs and project decisions.</p>
<ul>
<li><code>devkit agent-instructions</code> — Start here for DevKit work.</li>
<li><code>devkit &lt;command&gt; --help</code> — Commands and options (record changes via CLI only).</li>
</ul>
<!-- DEVKIT GUIDELINES END -->
Keep our rules.
`.replaceAll("\n", "\r\n");
		const customized = generated.replace("2.0.0", CLI_AGENT_NUDGE_VERSION).replace("CLI only", "team policy");
		await Bun.write(file("AGENTS.md"), generated);
		await Bun.write(file("CLAUDE.md"), customized);
		await cli("task", "list", "--json");
		expect(await read("AGENTS.md")).toStartWith(
			`# Project\r\n<!-- DEVKIT GUIDELINES START -->\r\n${currentVersion}\r\n## DevKit\r\n`,
		);
		expect(await read("AGENTS.md")).toEndWith("\r\nKeep our rules.\r\n");
		expect(await read("CLAUDE.md")).toBe(customized);
	});

	it.each(["v3.0.0", "v3.1.0"])("preserves a newer data version on startup and init (%s)", async (version) => {
		await Bun.write(file("devkit/config.yml"), `${config}devkit_data_version: ${version}\n`);
		await Bun.write(file("AGENTS.md"), oldBlock);
		await cli("task", "list", "--plain");
		expect(await read("AGENTS.md")).toBe(oldBlock);
		await cli("init", "Receipts", "--defaults", "--no-git");
		expect(Bun.YAML.parse(await read("devkit/config.yml"))).toMatchObject({ devkit_data_version: version });
		expect(await read("AGENTS.md")).toContain(currentVersion);
	});

	it("routes concurrent creates using the upgraded config and assigns the next IDs once", async () => {
		await Bun.write(file("devkit/config.yml"), `${config}projects: [Checkout]\n`);
		await Bun.write(
			file("devkit/tasks/task-1 - Original.md"),
			"---\nid: TASK-1\ntitle: Original\nstatus: Open\nproject: Checkout\n---\n",
		);
		const created = await Promise.all(
			Array.from({ length: 10 }, (_, i) => cli("task", "create", `Worker ${i}`).nothrow()),
		);
		for (const result of created) expect(result.exitCode).toBe(0);
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
		const tasks = (await cli("task", "list", "--sort", "id", "--json")).json().tasks;
		expect(tasks.map((task: { id: string }) => task.id)).toEqual(Array.from({ length: 11 }, (_, i) => `TASK-${i + 1}`));
	});

	it.each([".devkit", "devkit-data"])(
		"protects completed history on the first command in a root-config MCP project (%s)",
		async (folder) => {
			const custom =
				"# Project rules\nA quote: <!-- DEVKIT GUIDELINES START --> in prose.\n<!-- groma:start -->\nGroma\n<!-- groma:end -->\n";
			await Bun.write(file("AGENTS.md"), custom);
			await Bun.write(file("devkit.config.yml"), `${config}devkit_directory: ${folder}\n`);
			const parked = finished.replaceAll("TASK-2", "TASK-3").replace("Released", "Open");
			await Bun.write(file(`${folder}/archive/tasks/task-2 - Shipped.md`), finished);
			await Bun.write(file(`${folder}/archive/tasks/task-3 - Parked.md`), parked);
			const deletion = await cli("task", "delete", "2").nothrow();
			expect(deletion.exitCode).toBe(1);
			expect(deletion.stderr.toString()).toContain("--force");
			expect(await read(`${folder}/completed/task-2 - Shipped.md`)).toBe(finished);
			expect(await read(`${folder}/archive/tasks/task-3 - Parked.md`)).toBe(parked);
			const upgraded = Bun.YAML.parse(await read("devkit.config.yml"));
			expect(upgraded).toMatchObject({ devkit_data_version: "v2.2.0", devkit_directory: folder });
			expect(await read("AGENTS.md")).toBe(custom);
			await cli("init", "Receipts", "--defaults", "--no-git");
			expect(await read("AGENTS.md")).toStartWith(custom);
			expect(await read("AGENTS.md")).toContain(currentVersion);
			expect(await read(`${folder}/completed/task-2 - Shipped.md`)).toBe(finished);
		},
	);

	it("keeps readable documents available and retries a broken document after repair", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		const broken = "devkit/docs/doc-2 - Broken.md";
		await Bun.write(file("devkit/docs/doc-1 - Good.md"), "---\nid: doc-1\ntitle: Good\n---\nVisible\n");
		await Bun.write(file(broken), "---\nid: doc-2\ntitle: [broken\ntags: [receipt]\n---\n");

		const result = await cli("doc", "view", "doc-1", "--plain");
		expect(result.stdout.toString()).toContain("Visible");
		expect(result.stderr.toString()).toContain("doc-2 - Broken.md");
		expect(await read("devkit/config.yml")).toBe(config);
		const init = await cli("init", "Receipts", "--defaults", "--no-git").nothrow();
		expect(init.exitCode).toBe(1);
		expect(init.stderr.toString()).toContain("doc-2 - Broken.md");
		expect(await read("devkit/config.yml")).toBe(config);
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);

		await Bun.write(file(broken), "---\nid: doc-2\ntitle: Fixed\ntags: [receipt]\n---\n");
		const docs = await cli("doc", "list", "--labels", "receipt", "--json");
		expect(docs.json().documents).toMatchObject([{ id: "doc-2", labels: ["receipt"] }]);
		expect(Bun.YAML.parse(await read("devkit/config.yml"))).toMatchObject({ devkit_data_version: "v2.2.0" });
		expect(await Bun.file(file("AGENTS.md")).exists()).toBe(false);
	});

	it("leaves only a task with a shared ID in the archive and moves it after the repair", async () => {
		const archived = "devkit/archive/tasks/task-2 - Shipped.md";
		const existing = "devkit/completed/task-02 - Different.md";
		const different = finished.replace("Shipped", "Different");
		const broken = "devkit/docs/doc-1 - Broken.md";
		await Bun.write(file("devkit/config.yml"), `${config}projects: [Storefront]\n`);
		await Bun.write(
			file("devkit/tasks/task-1 - Receipt.md"),
			"---\nid: TASK-1\ntitle: Receipt\nstatus: Open\nproject: Storefront\n---\n",
		);
		await Bun.write(file("devkit/archive/tasks/task-3 - Paid.md"), finished.replace("TASK-2", "TASK-3"));
		await Bun.write(file(archived), finished.replace("title:", "project: Storefront\ntitle:"));
		await Bun.write(file(existing), different);
		await Bun.write(file(broken), "---\nid: doc-1\ntitle: [broken\n---\n");

		// Init stops before it converts the config. Its message must name a doctor command that works at this point.
		const init = await cli("init", "Receipts", "--defaults", "--no-git").nothrow();
		expect(init.stderr.toString()).toContain(`Cannot finish the 2.0 upgrade in ${root}.`);
		expect(init.stderr.toString()).toContain(
			"Run 'devkit --project . doctor' there to check duplicate task IDs: TASK-2.",
		);
		const doctor = await cli("--project", ".", "doctor").nothrow();
		expect(doctor.stdout.toString()).toContain("Repair preview");

		const view = await cli("task", "view", "1", "--json");
		expect(view.json().task).toMatchObject({ id: "TASK-1", labels: ["Storefront"] });
		expect(view.stderr.toString()).toContain("unreadable documents: doc-1 - Broken.md");
		expect(view.stderr.toString()).toContain("duplicate task IDs: TASK-2.");
		expect(await read("devkit/completed/task-3 - Paid.md")).toContain("TASK-3");
		// The task stays, but its category becomes a label. Without that, the config keeps a category that only this task uses.
		expect(await read(archived)).toBe(finished.replace("---\n", "---\nlabels:\n  - Storefront\n"));
		expect(await read(existing)).toBe(different);
		const converted = { ...(Bun.YAML.parse(config) as object), labels: ["Storefront"] };
		expect(Bun.YAML.parse(await read("devkit/config.yml"))).toEqual(converted);

		await unlink(file(existing));
		await unlink(file(broken));
		const completed = await cli("task", "list", "--completed", "--json");
		expect(completed.json().tasks).toMatchObject([{ id: "TASK-2" }, { id: "TASK-3" }]);
		expect(Bun.YAML.parse(await read("devkit/config.yml"))).toMatchObject({ devkit_data_version: "v2.2.0" });
	});

	it("keeps explicitly configured offline mounts alongside a legacy category", async () => {
		await Bun.write(file("devkit/config.yml"), `${config}projects: [Checkout, offline/, 'api\\']\n`);
		await Bun.write(
			file("devkit/tasks/task-1 - Receipt.md"),
			"---\nid: TASK-1\ntitle: Receipt\nstatus: Open\nproject: Checkout\n---\n",
		);
		await cli("--project", ".", "task", "list");
		const updated = Bun.YAML.parse(await read("devkit/config.yml"));
		expect(updated).toMatchObject({ projects: ["offline/", "api\\"], labels: ["Checkout"] });
	});

	it("names the ID and the files of finished tasks that cannot move and moves them after the repair", async () => {
		const ids = {
			// The filename has another ID.
			"devkit/archive/tasks/task-1 - Shipped.md": "TASK-2",
			// Another file has this ID in its filename.
			"devkit/archive/tasks/task-3 - Paid.md": "TASK-3",
			"devkit/completed/task-3 - Refund.md": "TASK-4",
			// The filename is taken in `completed`.
			"devkit/archive/tasks/task-5.md": "TASK-5",
			"devkit/completed/task-5.md": "TASK-6",
		};
		await Bun.write(file("devkit/config.yml"), config);
		for (const [path, id] of Object.entries(ids)) await Bun.write(file(path), finished.replace("TASK-2", id));

		const result = await cli("task", "list", "--json");
		expect(result.json().tasks).toEqual([]);
		for (const [path, id] of Object.entries(ids)) {
			expect(await read(path)).toBe(finished.replace("TASK-2", id));
		}
		for (const [id, ...paths] of [
			["TASK-2", "devkit/archive/tasks/task-1 - Shipped.md"],
			["TASK-3", "devkit/archive/tasks/task-3 - Paid.md", "devkit/completed/task-3 - Refund.md"],
			["TASK-5", "devkit/archive/tasks/task-5.md", "devkit/completed/task-5.md"],
		]) {
			expect(result.stderr.toString()).toContain(`${id} (${paths.map(file).join(", ")})`);
		}
		expect(await read("devkit/config.yml")).toBe(config);

		await rename(file("devkit/archive/tasks/task-1 - Shipped.md"), file("devkit/archive/tasks/task-2 - Shipped.md"));
		await rename(file("devkit/completed/task-3 - Refund.md"), file("devkit/completed/task-4 - Refund.md"));
		await rename(file("devkit/completed/task-5.md"), file("devkit/completed/task-6.md"));
		const completed = await cli("task", "list", "--completed", "--json");
		const completedIds = completed.json().tasks.map((task: { id: string }) => task.id);
		expect(completedIds).toEqual(["TASK-2", "TASK-3", "TASK-4", "TASK-5", "TASK-6"]);
		expect(await read("devkit/config.yml")).toContain("devkit_data_version");
	});

	it("does not mistake current agent instructions for an upgraded project", async () => {
		const edited = oldBlock.replace("1.57.4", CLI_AGENT_NUDGE_VERSION).replace("Old", "Team workflow");
		await Bun.write(file("AGENTS.md"), edited);
		await Bun.write(file("devkit/config.yml"), config);
		await Bun.write(file("devkit/archive/tasks/task-2 - Shipped.md"), finished);
		const completed = await cli("task", "list", "--completed", "--json");
		expect(completed.json().tasks).toMatchObject([{ id: "TASK-2" }]);
		expect(completed.stderr.toString()).toContain("config");
		expect(await read("AGENTS.md")).toBe(edited);
	});

	it("keeps configured children and never repeats a data upgrade when instructions change", async () => {
		const workspace = `${config}projects: [api, ./offline]\n`;
		await Bun.write(file("devkit/config.yml"), workspace);
		await Bun.write(file("api/devkit/config.yml"), "project_name: API\nfilesystem_only: true\n");
		const unversioned = oldBlock.replace(/<!-- devkit-instructions-version: .* -->\n/, "");
		await Bun.write(file("AGENTS.md"), unversioned);
		const doc = "devkit/docs/doc-1 - Guide.md";
		await Bun.write(file(doc), "---\nid: doc-1\ntitle: Guide\ntags: [api]\n---\n");
		await cli("--project", ".", "task", "list");
		expect(Bun.YAML.parse(await read("devkit/config.yml"))).toMatchObject({ projects: ["api", "./offline"] });
		expect(await read("AGENTS.md")).toContain(currentVersion);
		expect(await read(doc)).toContain("labels:");
		await cli("--project", ".", "config", "set", "defaultPort", "7001");
		expect(Bun.YAML.parse(await read("devkit/config.yml"))).toMatchObject({ devkit_data_version: "v2.2.0" });
		const archived = "devkit/archive/tasks/task-2 - Shipped.md";
		await Bun.write(file(archived), finished);
		await cli("--project", ".", "task", "list");
		expect(await read(archived)).toBe(finished);
		await Bun.write(file("AGENTS.md"), oldBlock);
		await cli("--project", ".", "task", "list");
		expect(await read(archived)).toBe(finished);
		expect(await read("AGENTS.md")).toBe(oldBlock);
	});

	/** Runs the upgrade while another program works: `change` runs once, right after this step of the upgrade. */
	async function upgradeDuring(
		step: "taskFilesForRecordMove" | "listStoredDocuments" | "checkoutGuard",
		change: () => Promise<unknown>,
	) {
		const original = FileSystem.prototype[step] as (this: FileSystem, arg?: unknown) => Promise<unknown>;
		const spy = spyOn(FileSystem.prototype, step).mockImplementationOnce(async function (
			this: FileSystem,
			arg?: unknown,
		) {
			const result = await original.call(this, arg);
			// The change needs a new folder time, and some file systems store times in steps of several milliseconds.
			await Bun.sleep(20);
			await change();
			return result as never;
		});
		try {
			await upgradeV1Project(root);
		} finally {
			spy.mockRestore();
		}
	}

	for (const { record, listing, fields, from, to } of [
		{
			record: "a moved task",
			listing: "taskFilesForRecordMove",
			fields: "id: TASK-1\nproject: Storefront",
			from: "devkit/tasks/task-1 - Receipt.md",
			to: "devkit/completed/task-1 - Receipt.md",
		},
		{
			record: "a moved draft",
			listing: "taskFilesForRecordMove",
			fields: "id: DRAFT-1\nproject: Storefront",
			from: "devkit/drafts/draft-1 - Receipt.md",
			to: "devkit/archive/drafts/draft-1 - Receipt.md",
		},
		{
			record: "a moved document from a subfolder",
			listing: "listStoredDocuments",
			fields: "id: doc-1\ntags: [Storefront]",
			from: "devkit/docs/finance/doc-1 - Receipt.md",
			to: "devkit/archive/docs/finance/doc-1 - Receipt.md",
		},
	] as const) {
		it(`upgrades ${record} at its new place`, async () => {
			await Bun.write(file("devkit/config.yml"), config);
			await Bun.write(file(from), `---\n${fields}\ntitle: Receipt\n---\n`);
			await mkdir(file(dirname(to)), { recursive: true });
			await upgradeDuring(listing, () => rename(file(from), file(to)));
			expect(await read(to)).toContain("labels:\n  - Storefront\n");
			expect(await read(to)).not.toMatch(/project:|tags:/);
			expect(Bun.YAML.parse(await read("devkit/config.yml"))).toMatchObject({ devkit_data_version: "v2.2.0" });
		});
	}

	it("upgrades a task that another program saves during every read, and finishes after a quiet read", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		const task = "devkit/tasks/task-1 - Receipt.md";
		await Bun.write(file(task), "---\nid: TASK-1\nproject: Storefront\n---\n");
		const listFiles = FileSystem.prototype.taskFilesForRecordMove;
		const saves = spyOn(FileSystem.prototype, "taskFilesForRecordMove").mockImplementation(async function (
			this: FileSystem,
		) {
			const files = await listFiles.call(this);
			// As in `upgradeDuring`, the save needs a new folder time.
			await Bun.sleep(20);
			await Bun.write(file("devkit/tasks/.saved"), `${await read(task)}Saved\n`);
			await rename(file("devkit/tasks/.saved"), file(task));
			return files;
		});
		try {
			await upgradeV1Project(root);
			expect(await read(task)).toContain("labels:\n  - Storefront\n");
			expect(await read("devkit/config.yml")).toBe(config);
			await expect(upgradeV1Project(root, "init")).rejects.toThrow("Record files kept changing during the upgrade.");
		} finally {
			saves.mockRestore();
		}
		await upgradeV1Project(root);
		expect(await read("devkit/config.yml")).toContain("devkit_data_version");
	});

	it("upgrades tasks that move while it writes", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		const names = ["task-1 - Receipt.md", "task-2 - Refund.md"];
		for (const [index, name] of names.entries()) {
			await Bun.write(file(`devkit/tasks/${name}`), `---\nid: TASK-${index + 1}\nproject: Storefront\n---\n`);
		}
		await mkdir(file("devkit/completed"));
		// `checkoutGuard` returns the last check before a write. When both tasks move at the first check, the first write
		// creates its old file again and the second write finds no file.
		const guard = spyOn(FileSystem.prototype, "checkoutGuard").mockResolvedValueOnce(async () => {
			for (const name of names) await rename(file(`devkit/tasks/${name}`), file(`devkit/completed/${name}`));
		});
		try {
			await upgradeV1Project(root);
		} finally {
			guard.mockRestore();
		}
		for (const name of names) expect(await read(`devkit/completed/${name}`)).toContain("labels:\n  - Storefront\n");
		const records = await Array.fromAsync(new Bun.Glob("devkit/**/*.md").scan(root), read);
		expect(records.filter((text) => text.includes("project:"))).toEqual([]);
		expect(await read("devkit/config.yml")).toContain("devkit_data_version");
	});

	it("stops when a task never stops moving", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		let from = file("devkit/tasks/task-1 - Receipt.md");
		let to = file("devkit/completed/task-1 - Receipt.md");
		await Bun.write(from, "---\nid: TASK-1\nproject: Storefront\n---\n");
		await mkdir(dirname(to));
		const guard = spyOn(FileSystem.prototype, "checkoutGuard").mockImplementation(async () => {
			await rename(from, to);
			[from, to] = [to, from];
			return async () => {};
		});
		try {
			await expect(upgradeV1Project(root)).rejects.toThrow("Record files kept changing during the upgrade.");
		} finally {
			guard.mockRestore();
		}
		expect(await read("devkit/config.yml")).toBe(config);
	});

	it("stops when a write fails and the record has not moved", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		await Bun.write(file("devkit/tasks/task-1 - Receipt.md"), "---\nid: TASK-1\nproject: Storefront\n---\n");
		const upgrade = upgradeDuring("checkoutGuard", () => Promise.reject(new Error("The disk is full")));
		await expect(upgrade).rejects.toThrow("The disk is full");
	});

	it("finishes when Git switches the branch during a write", async () => {
		await Bun.write(file("devkit/config.yml"), config.replace("filesystem_only: true\n", ""));
		const task = "devkit/tasks/task-1 - Receipt.md";
		await Bun.write(file(task), "---\nid: TASK-1\nproject: Storefront\n---\n");
		await $`git init`.cwd(root).quiet();
		await upgradeDuring("checkoutGuard", () => $`git switch -c other`.cwd(root).quiet());
		expect(await read(task)).toContain("labels:\n  - Storefront\n");
		expect(await read("devkit/config.yml")).toContain("devkit_data_version");
	});

	it("waits while Git moves a task to another folder", async () => {
		await Bun.write(file("devkit/config.yml"), config.replace("filesystem_only: true\n", ""));
		await $`git init`.cwd(root).quiet();
		// Git holds this lock while it switches branches. It removes all old files before it writes the new ones.
		const lock = file(".git/index.lock");
		await Bun.write(lock, "");
		const upgrade = upgradeV1Project(root);
		await Bun.sleep(200);
		const task = "devkit/completed/task-1 - Receipt.md";
		await Bun.write(file(task), "---\nid: TASK-1\ntitle: Receipt\nproject: Storefront\n---\n");
		await unlink(lock);
		await upgrade;
		expect(await read(task)).toContain("labels:\n  - Storefront\n");
	});

	it("stops at a task with invalid text", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		const task = file("devkit/tasks/task-1 - Receipt.md");
		const text = new TextEncoder().encode("---\nid: TASK-1\nproject: Storefront\n---\n");
		await Bun.write(task, new Uint8Array([...text, 0xff]));
		await expect(upgradeV1Project(root)).rejects.toThrow(`Cannot upgrade ${task}`);
		expect(await read("devkit/config.yml")).toBe(config);
	});

	it.skipIf(isWindows())("stops at a link that breaks while no record moves", async () => {
		await Bun.write(file("devkit/config.yml"), config);
		await Bun.write(file("shared.md"), "---\nid: TASK-1\ntitle: Receipt\nproject: Storefront\n---\n");
		const link = file("devkit/tasks/task-1 - Receipt.md");
		await mkdir(dirname(link));
		await symlink(file("shared.md"), link);
		const upgrade = upgradeDuring("taskFilesForRecordMove", () => unlink(file("shared.md")));
		await expect(upgrade).rejects.toThrow(`Cannot upgrade ${link}: ENOENT`);
		expect(await read("devkit/config.yml")).toBe(config);
	});

	it("migrates unambiguous unmarked task sections on v2.0.2 -> v2.2.0 and leaves ambiguous ones with a doctor notice", async () => {
		await Bun.write(file("devkit/config.yml"), `${config}devkit_data_version: "v2.0.2"\n`);
		const cleanTask = "devkit/tasks/task-1 - Clean.md";
		const completedTask = "devkit/completed/task-2 - Done.md";
		const ambigTask = "devkit/tasks/task-3 - Ambig.md";
		const cleanContent = [
			"---",
			"id: TASK-1",
			"title: Clean",
			"status: Open",
			"---",
			"",
			"## Description",
			"",
			"Body text",
			"",
			"```md",
			"## Description",
			"",
			"Example",
			"```",
			"",
			"## Acceptance Criteria",
			"",
			"- [ ] Check me",
			"",
		].join("\n");
		const completedContent = "---\nid: TASK-2\ntitle: Done\nstatus: Released\n---\n\n## Description\n\nShipped.\n";
		const ambigContent =
			"---\nid: TASK-3\ntitle: Ambig\nstatus: Open\n---\n\n## Description\n\nIntro\n\n## Custom\n\nDetails\n";
		await Bun.write(file(cleanTask), cleanContent);
		await Bun.write(file(completedTask), completedContent);
		await Bun.write(file(ambigTask), ambigContent);

		const result = await cli("task", "list", "--json");
		expect(result.exitCode).toBe(0);
		expect(result.stderr.toString()).toContain("ambiguous unmarked sections");
		expect(result.stderr.toString()).toContain("devkit doctor");
		expect(Bun.YAML.parse(await read("devkit/config.yml"))).toMatchObject({ devkit_data_version: "v2.2.0" });

		const cleanAfter = await read(cleanTask);
		expect(cleanAfter).toContain(
			"<!-- SECTION:DESCRIPTION:BEGIN -->\nBody text\n\n```md\n## Description\n\nExample\n```\n<!-- SECTION:DESCRIPTION:END -->",
		);
		expect(cleanAfter).toContain("<!-- AC:BEGIN -->\n- [ ] #1 Check me\n<!-- AC:END -->");
		expect(await read(completedTask)).toContain(
			"<!-- SECTION:DESCRIPTION:BEGIN -->\nShipped.\n<!-- SECTION:DESCRIPTION:END -->",
		);
		expect(await read(ambigTask)).toBe(ambigContent);
	});
});
