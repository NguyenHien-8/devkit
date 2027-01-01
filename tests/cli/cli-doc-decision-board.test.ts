import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/index.ts";
import type { Decision } from "../../src/features/decisions/types/decisions.ts";
import type { Document } from "../../src/features/documents/types/documents.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";
import { ApiClient } from "../../src/shared/web/lib/api.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "../support/test-utils.ts";

let TEST_DIR: string;
const CLI_PATH = getTestCliPath();

describe("CLI Integration", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli");
		await mkdir(TEST_DIR, { recursive: true });
	});

	afterEach(async () => {
		await safeCleanup(TEST_DIR);
	});

	it("pins the workspace, scopes duplicate IDs and only publishes selected projects and drafts", async () => {
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		for (const [path, name, projects] of [
			[".", "Root", ["app", "private"]],
			["app", "App", ["lib"]],
			["app/lib", "Library", []],
			["private", "Hidden checkout", []],
		] as const) {
			const root = join(TEST_DIR, path);
			await mkdir(root, { recursive: true });
			await Bun.write(
				join(root, "devkit/config.yml"),
				`project_name: "${name}"\ndevkit_data_version: "${DEVKIT_DATA_VERSION}"\nprojects: ${JSON.stringify(projects)}\nremote_operations: false\n`,
			);
			await Bun.write(
				join(root, "devkit/tasks/task-1 - Example.md"),
				`---\nid: TASK-1\ntitle: ${name}\nstatus: To Do\ncreated_date: '2026-01-01'\n---\n`,
			);
			await Bun.write(
				join(root, "devkit/drafts/draft-1 - Preview.md"),
				"---\nid: DRAFT-1\ntitle: Confidential preview\nstatus: Draft\n---\n",
			);
		}
		await $`git add .`.cwd(TEST_DIR).quiet();
		await $`git commit -m publication`.cwd(TEST_DIR).quiet();
		const revision = (await $`git rev-parse HEAD`.cwd(TEST_DIR).quiet()).text().trim();
		await appendFile(join(TEST_DIR, "devkit/tasks/task-1 - Example.md"), "Dirty edit");
		const output = join(TEST_DIR, "public");
		const publish = async (...args: string[]) => {
			await $`bun ${CLI_PATH} browser export ${output} --revision ${revision} --tasks ${args}`.cwd(TEST_DIR).quiet();
			const html = await Bun.file(join(output, "index.html")).text();
			const json = html.match(/id="devkit-snapshot">(.*?)<\/script>/s)?.[1] ?? "";
			expect(json).not.toMatch(/Hidden checkout|Dirty edit|private|filePath|worktree/);
			return JSON.parse(json);
		};
		const snapshot = await publish("--include-project", "app", "lib");
		expect(snapshot.revision).toBe(revision);
		expect(snapshot.tasks[0].title).toBe("Root");
		expect(snapshot.docs).toBeUndefined();
		expect(JSON.stringify(snapshot)).not.toContain("Confidential preview");
		expect(snapshot.workspace.projects).toMatchObject([
			{ id: "app", snapshot: { tasks: [{ id: "TASK-1", title: "App" }] } },
			{ id: "lib", parentId: "app", snapshot: { tasks: [{ id: "TASK-1", title: "Library" }] } },
		]);
	});

	it("publishes only root drafts when explicitly selected", async () => {
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		await Bun.write(
			join(TEST_DIR, "devkit/config.yml"),
			`project_name: Root\ndevkit_data_version: "${DEVKIT_DATA_VERSION}"\nprojects: ["app"]\n`,
		);
		await Bun.write(
			join(TEST_DIR, "devkit/drafts/draft-1 - Preview.md"),
			"---\nid: DRAFT-1\ntitle: Confidential preview\nstatus: Draft\n---\n",
		);
		await $`git add devkit`.cwd(TEST_DIR).quiet();
		await $`git commit -m drafts`.cwd(TEST_DIR).quiet();
		const revision = (await $`git rev-parse HEAD`.cwd(TEST_DIR).quiet()).text().trim();
		await $`bun ${CLI_PATH} browser export public --revision ${revision} --drafts`.cwd(TEST_DIR).quiet();
		const html = await Bun.file(join(TEST_DIR, "public/index.html")).text();
		const rootOnly = JSON.parse(html.match(/id="devkit-snapshot">(.*?)<\/script>/s)?.[1] ?? "");
		expect(rootOnly.tasks).toBeUndefined();
		expect(rootOnly.drafts[0].title).toBe("Confidential preview");
		expect(rootOnly.workspace.projects).toEqual([]);
	});

	it("keeps a working publication when a pinned attachment is missing", async () => {
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		await Bun.write(
			join(TEST_DIR, "devkit/config.yml"),
			`project_name: "Demo"\ndevkit_data_version: "${DEVKIT_DATA_VERSION}"\n`,
		);
		await Bun.write(join(TEST_DIR, "devkit/docs/guide.md"), "![Missing](/assets/missing.png)");
		await $`git add devkit`.cwd(TEST_DIR).quiet();
		await $`git commit -m records`.cwd(TEST_DIR).quiet();
		const revision = (await $`git rev-parse HEAD`.cwd(TEST_DIR).quiet()).text().trim();
		const page = join(TEST_DIR, "public/index.html");
		await Bun.write(page, '<script id="devkit-snapshot"></script>');
		const before = await Bun.file(page).text();
		const result = await $`bun ${CLI_PATH} browser export public --revision ${revision} --docs`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr.toString()).toContain("Missing published attachment");
		expect(await Bun.file(page).text()).toBe(before);
	});

	it("refuses an unknown publication project before writing the site", async () => {
		await initializeTestProject(new Core(TEST_DIR), "Root", true);
		const result = await $`bun ${CLI_PATH} browser export public --include-project unknown`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		expect(result.exitCode).not.toBe(0);
		expect(result.stderr.toString()).toContain("registered projects");
		expect(await Bun.file(join(TEST_DIR, "public", "index.html")).exists()).toBe(false);
	});

	it("keeps exported links at the task's branch and excludes unselected sections", async () => {
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		const core = new Core(TEST_DIR);
		await initializeTestProject(core, "Published DevKit", true);
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Missing configuration");
		await core.fs.saveConfig({ ...config, checkActiveBranches: true, remoteOperations: false });
		const doc = join(core.fs.docsDir, "guide.md");
		const decision = join(core.fs.decisionsDir, "choice.md");
		await Bun.write(doc, "---\nid: doc-1\ntitle: Original guide\n---\n");
		await Bun.write(decision, "---\nid: decision-1\ntitle: Original rule\nstatus: accepted\n---\n");
		await core.createTaskFromInput({ title: "Original prerequisite" }, false);
		await $`git add devkit`.cwd(TEST_DIR).quiet();
		await $`git commit -m base`.cwd(TEST_DIR).quiet();
		await $`git switch -c feature`.cwd(TEST_DIR).quiet();
		await core.createTaskFromInput(
			{ title: "Feature only", dependencies: ["TASK-1"], decisions: ["decision-1"], documentation: ["doc-1"] },
			false,
		);
		await $`git add devkit`.cwd(TEST_DIR).quiet();
		await $`git commit -m feature`.cwd(TEST_DIR).quiet();
		await $`git switch main`.cwd(TEST_DIR).quiet();
		await core.updateTaskFromInput("1", { title: "Changed on main", status: "Done" }, false);
		await Bun.write(doc, "---\nid: doc-1\ntitle: Main guide\n---\n");
		await Bun.write(decision, "---\nid: decision-1\ntitle: Main rule\nstatus: rejected\n---\n");
		const output = join(TEST_DIR, "public");
		const snapshot = async () => {
			const html = await Bun.file(join(output, "index.html")).text();
			const data = html.match(/id="devkit-snapshot">(\{[\s\S]+?\})<\/script>/)?.[1];
			if (!data) throw new Error("Missing published snapshot");
			expect(data).not.toContain(TEST_DIR);
			return JSON.parse(data);
		};
		await $`bun ${CLI_PATH} browser export ${output} --tasks --docs --decisions --architecture-map ../architecture/auto/`
			.cwd(TEST_DIR)
			.quiet();
		const published = await snapshot();
		expect(published.architectureMap).toBe("../architecture/auto/");
		expect(published.decisions[0].title).toBe("Main rule");
		const detail = await new ApiClient({}, published).fetchTask("TASK-2");
		expect(detail.readiness.isBlocked).toBe(true);
		expect(detail.dependencyGraph.nodes.find((node) => node.id === "TASK-1")).toMatchObject({
			title: "Original prerequisite",
			completed: false,
		});
		expect(detail.resolvedDecisions).toEqual([{ id: "decision-1", title: "Original rule", status: "accepted" }]);
		expect(detail.decisionNotices).toBeUndefined();
		expect(detail.resolvedDocuments?.[0]?.title).toBe("Original guide");
		await $`bun ${CLI_PATH} browser export ${output} --tasks`.cwd(TEST_DIR).quiet();
		const tasksOnly = JSON.stringify(await snapshot());
		expect(tasksOnly).not.toContain("architectureMap");
		expect(tasksOnly).not.toMatch(/(Original|Main) (guide|rule)/);
		core.disposeContentStore();
	});

	it("removes document data and attachments when re-exporting with only --tasks", async () => {
		await $`git init -b main`.cwd(TEST_DIR).quiet();
		const core = new Core(TEST_DIR);
		await initializeTestProject(core, "Published DevKit");
		await $`bun ${CLI_PATH} task create "Publish this task" -d ${"[Task attachment](/assets/task.txt)"} --plain`
			.cwd(TEST_DIR)
			.quiet();
		await core.createDocument(
			{
				id: "doc-1",
				title: "Publishing guide",
				createdDate: "2026-01-01",
				rawContent: "[Guide attachment][file]\n\n[Task attachment](/assets/TASK.txt)\n\n[file]: /assets/guide.txt",
			},
			false,
		);
		await Bun.write(join(core.fs.docsDir, "guides", "README.md"), "# Unmanaged export proof");
		const assets = join(core.fs.docsDir, "..", "assets");
		const output = join(TEST_DIR, "public", "devkit");
		await Bun.write(join(assets, "task.txt"), "task attachment");
		await Bun.write(join(assets, "guide.txt"), "guide attachment");
		await Bun.write(join(output, "assets", "site.txt"), "site attachment");

		const index = Bun.file(join(output, "index.html"));
		await $`bun ${CLI_PATH} browser export ${output} --tasks --docs`.cwd(TEST_DIR).quiet();
		expect(await index.text()).toContain("Publishing guide");
		expect(await index.text()).toContain("Unmanaged export proof");
		expect(await Bun.file(join(output, "assets", "guide.txt")).text()).toBe("guide attachment");

		await $`bun ${CLI_PATH} browser export ${output} --tasks`.cwd(TEST_DIR).quiet();
		const taskExport = await index.text();
		expect(taskExport).toContain("Publish this task");
		expect(taskExport).not.toContain("Publishing guide");
		expect(taskExport).not.toContain("Unmanaged export proof");
		expect(await Bun.file(join(output, "assets", "guide.txt")).exists()).toBe(false);
		expect(await Bun.file(join(output, "assets", "task.txt")).text()).toBe("task attachment");
		expect(await Bun.file(join(output, "assets", "site.txt")).text()).toBe("site attachment");
	});

	describe("doc and decision commands", () => {
		beforeEach(async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "Doc Test Project");
		});

		it("should create and list documents", async () => {
			const core = new Core(TEST_DIR);
			const doc: Document = {
				id: "doc-1",
				title: "Guide",
				createdDate: "2025-06-08",
				rawContent: "Content",
			};
			await core.createDocument(doc, false);

			const docs = await core.fs.listDocuments();
			expect(docs).toHaveLength(1);
			expect(docs[0]?.title).toBe("Guide");
		});

		it("should create documents in a subpath and print the persisted path", async () => {
			const result = await $`bun ${CLI_PATH} doc create "Setup Guide" -p guides/setup`.cwd(TEST_DIR).quiet();
			expect(result.exitCode).toBe(0);
			const stdout = result.stdout.toString();
			expect(stdout).toContain("Created document doc-1");
			expect(stdout).toContain("Path: devkit/docs/guides/setup/Setup-Guide.md");

			const core = new Core(TEST_DIR);
			const docs = await core.fs.listDocuments();
			expect(docs[0]?.path).toBe("guides/setup/Setup-Guide.md");
		});

		it("should accept --plain on doc create and print the plain result", async () => {
			const result = await $`bun ${CLI_PATH} doc create "Setup Guide" --plain`.cwd(TEST_DIR).quiet().nothrow();
			expect(result.exitCode).toBe(0);
			expect(result.stderr.toString()).not.toContain("unknown option");
			const stdout = result.stdout.toString();
			expect(stdout).toContain("Created document doc-1");
			expect(stdout).toContain("Path: devkit/docs/Setup-Guide.md");
		});

		it("should reject unsafe document paths", async () => {
			const result = await $`bun ${CLI_PATH} doc create "Unsafe" -p ../outside`.cwd(TEST_DIR).quiet().nothrow();
			expect(result.exitCode).not.toBe(0);
			expect(result.stderr.toString()).toContain("Document path cannot include traversal segments.");
		});

		it("should update document content, labels, and path, and filter doc list by --labels", async () => {
			const core = new Core(TEST_DIR);
			await core.createDocument(
				{
					id: "doc-1",
					title: "Setup Guide",
					createdDate: "2025-06-08",
					rawContent: "Old content",
					labels: ["setup"],
				},
				false,
				"guides/setup",
			);

			const updatedContent = "# Updated\n\nRun install steps.";
			const result =
				await $`bun ${CLI_PATH} doc edit doc-1 --title "Install Runbook" --content ${updatedContent} -l ops,runbook -p runbooks`
					.cwd(TEST_DIR)
					.quiet();
			expect(result.exitCode).toBe(0);
			expect(result.stdout.toString()).toContain("Updated document doc-1");
			expect(result.stdout.toString()).toContain("Path: devkit/docs/runbooks/Setup-Guide.md");

			await $`bun ${CLI_PATH} doc edit doc-1 --add-label guide --remove-label ops`.cwd(TEST_DIR).quiet();

			const docs = await core.fs.listDocuments();
			const updated = docs.find((doc) => doc.id === "doc-1");
			expect(updated?.title).toBe("Install Runbook");
			expect(updated?.labels).toEqual(["runbook", "guide"]);
			expect(updated?.path).toBe("runbooks/Setup-Guide.md");
			expect(updated?.rawContent).toBe(updatedContent);

			await $`bun ${CLI_PATH} doc create "Architecture Notes" -l architecture`.cwd(TEST_DIR).quiet();
			const filtered = await $`bun ${CLI_PATH} doc list --labels GUIDE,runbook --plain`.cwd(TEST_DIR).text();
			expect(filtered).toContain("doc-1 - Install Runbook");
			expect(filtered).not.toContain("doc-2 - Architecture Notes");

			const blank = await $`bun ${CLI_PATH} doc edit doc-1 --title Changed --label ${""}`
				.cwd(TEST_DIR)
				.nothrow()
				.quiet();
			expect(blank.exitCode).toBe(1);
			expect(blank.stderr.toString()).toContain("--clear-labels");
			expect(await core.getDocument("doc-1")).toMatchObject({
				title: "Install Runbook",
				labels: ["runbook", "guide"],
			});

			await $`bun ${CLI_PATH} doc edit doc-1 --clear-labels`.cwd(TEST_DIR).quiet();
			expect((await core.getDocument("doc-1"))?.labels).toBeUndefined();
		});

		it("requires an explicit clear instead of saving a blank document replacement", async () => {
			const core = new Core(TEST_DIR);
			const doc = await core.createDocumentFromInput({ title: "Guide", content: "Keep this" });
			for (const flags of [
				["--content", ""],
				["--content", "  \n"],
				["--clear-content", "--content", "Other"],
			]) {
				const result = await $`bun ${CLI_PATH} doc edit ${doc.id} --title "Changed" ${flags}`
					.cwd(TEST_DIR)
					.quiet()
					.nothrow();
				expect(result.exitCode).not.toBe(0);
				expect(result.stderr.toString()).toContain("--clear-content");
				expect(await core.getDocument(doc.id)).toMatchObject({ title: "Guide", rawContent: "Keep this" });
			}
			await $`bun ${CLI_PATH} doc edit ${doc.id} --clear-content`.cwd(TEST_DIR).quiet();
			expect((await core.getDocument(doc.id))?.rawContent).toBe("");
		});

		it("should preserve omitted document fields when updating", async () => {
			const core = new Core(TEST_DIR);
			await core.createDocument(
				{
					id: "doc-1",
					title: "Setup Guide",
					createdDate: "2025-06-08",
					rawContent: "Keep this content",
					labels: ["setup", "guide"],
				},
				false,
				"guides",
			);

			await $`bun ${CLI_PATH} doc edit doc-1 --title "Setup Handbook"`.cwd(TEST_DIR).quiet();

			const docs = await core.fs.listDocuments();
			const updated = docs.find((doc) => doc.id === "doc-1");
			expect(updated?.title).toBe("Setup Handbook");
			expect(updated?.labels).toEqual(["setup", "guide"]);
			expect(updated?.path).toBe("guides/Setup-Guide.md");
			expect(updated?.rawContent).toBe("Keep this content");
		});

		it("should reject invalid document update inputs", async () => {
			const core = new Core(TEST_DIR);
			await core.createDocument(
				{
					id: "doc-1",
					title: "Setup Guide",
					createdDate: "2025-06-08",
					rawContent: "Content",
				},
				false,
			);

			const missing = await $`bun ${CLI_PATH} doc edit doc-404 --content "Nope"`.cwd(TEST_DIR).quiet().nothrow();
			expect(missing.exitCode).not.toBe(0);
			expect(missing.stderr.toString()).toContain("Document not found: doc-404");

			const conflictingLabels = await $`bun ${CLI_PATH} doc edit doc-1 --label guide --add-label ops`
				.cwd(TEST_DIR)
				.quiet()
				.nothrow();
			expect(conflictingLabels.exitCode).not.toBe(0);
			expect(conflictingLabels.stderr.toString()).toContain(
				"Cannot combine --label with --add-label or --remove-label",
			);

			const unsafePath = await $`bun ${CLI_PATH} doc edit doc-1 --content "Nope" -p ../outside`
				.cwd(TEST_DIR)
				.quiet()
				.nothrow();
			expect(unsafePath.exitCode).not.toBe(0);
			expect(unsafePath.stderr.toString()).toContain("Document path cannot include traversal segments.");
		});

		it("should create and list decisions", async () => {
			const core = new Core(TEST_DIR);
			const decision: Decision = {
				id: "decision-1",
				title: "Choose Stack",
				date: "2025-06-08",
				status: "accepted",
				context: "context",
				decision: "decide",
				consequences: "conseq",
				rawContent: "",
			};
			await core.createDecision(decision, false);
			const decisions = await core.fs.listDecisions();
			expect(decisions).toHaveLength(1);
			expect(decisions[0]?.title).toBe("Choose Stack");
		});

		it("should accept --plain when creating a decision", async () => {
			const result = await $`bun ${CLI_PATH} decision create "Choose Stack" --plain`.cwd(TEST_DIR).quiet().nothrow();
			expect(result.exitCode).toBe(0);
			expect(result.stderr.toString()).toBe("");

			const stdout = result.stdout.toString();
			expect(stdout.trim()).toBe("Created decision decision-1");
			expect(stdout.includes("[")).toBe(false);

			const core = new Core(TEST_DIR);
			const decisions = await core.fs.listDecisions();
			expect(decisions).toHaveLength(1);
			expect(decisions[0]?.title).toBe("Choose Stack");
		});

		it("should list decisions with id, title, and status as plain text", async () => {
			await $`bun ${CLI_PATH} decision create "Choose Stack" -s accepted`.cwd(TEST_DIR).quiet();
			await appendFile(join(TEST_DIR, "devkit", "config.yml"), '\ndecision_statuses: ["accepted", "Under Review"]\n');
			await $`bun ${CLI_PATH} decision create "Under review decision" -s "Under Review"`.cwd(TEST_DIR).quiet();

			const result = await $`bun ${CLI_PATH} decision list --plain`.cwd(TEST_DIR).quiet();
			expect(result.exitCode).toBe(0);
			const lines = result.stdout.toString().trim().split("\n");
			expect(lines).toEqual([
				"decision-1 - Choose Stack (accepted)",
				"decision-2 - Under review decision (Under Review)",
			]);
		});

		it("should show decision dates as task view does and keep the stored dates in JSON", async () => {
			const core = new Core(TEST_DIR);
			const created = await core.createDecisionFromInput({ title: "Choose Stack" });
			const decision = await core.updateDecisionFromInput(created.id, { status: "accepted" });
			const updatedDate = decision.updatedDate ?? "";
			// task view --plain shows a stored 2026-12-11T07:49:17Z as 2026-12-11 07:49 (UTC).
			const asShown = (stored: string) => `${stored.slice(0, 10)} ${stored.slice(11, 16)} (UTC)`;

			const plain = await $`bun ${CLI_PATH} decision view ${decision.id} --plain`.cwd(TEST_DIR).quiet();
			expect(plain.stdout.toString()).toContain(`\nDate: ${asShown(decision.date)}\n`);
			expect(plain.stdout.toString()).toContain(`\nUpdated: ${asShown(updatedDate)}\n`);

			const json = await $`bun ${CLI_PATH} decision view ${decision.id} --json`.cwd(TEST_DIR).quiet();
			const viewed = JSON.parse(json.stdout.toString()).decision;
			expect([viewed.date, viewed.updatedAt]).toEqual([decision.date, updatedDate]);
		});

		it("should default to text output when stdout is not a TTY", async () => {
			await $`bun ${CLI_PATH} decision create "Choose Stack"`.cwd(TEST_DIR).quiet();

			const result = await $`bun ${CLI_PATH} decision list`.cwd(TEST_DIR).quiet();
			expect(result.exitCode).toBe(0);
			expect(result.stdout.toString().trim()).toBe("decision-1 - Choose Stack (proposed)");
		});

		it("should report an empty decision log in both output modes", async () => {
			const plain = await $`bun ${CLI_PATH} decision list --plain`.cwd(TEST_DIR).quiet();
			expect(plain.exitCode).toBe(0);
			expect(plain.stdout.toString().trim()).toBe("No decisions found.");

			const json = await $`bun ${CLI_PATH} decision list --json`.cwd(TEST_DIR).quiet();
			expect(json.exitCode).toBe(0);
			expect(JSON.parse(json.stdout.toString())).toEqual({
				schemaVersion: 3,
				kind: "decision-list",
				decisions: [],
			});
		});
	});

	describe("board view command", () => {
		beforeEach(async () => {
			await $`git init -b main`.cwd(TEST_DIR).quiet();

			const core = new Core(TEST_DIR);
			await initializeTestProject(core, "Board Test Project", true);
		});

		it("should print the configured project name in the piped board header", async () => {
			const core = new Core(TEST_DIR);
			await core.createTask(
				{
					id: "task-1",
					title: "Todo Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "A task in todo",
				},
				false,
			);

			// Piping makes stdout a non-TTY, which is the plain-text board fallback.
			const result = await $`bun ${CLI_PATH} board`.cwd(TEST_DIR).quiet().nothrow();
			expect(result.exitCode).toBe(0);
			expect(result.stdout.toString()).toContain("Project: Board Test Project");
		});

		it("should display kanban board with tasks grouped by status", async () => {
			const core = new Core(TEST_DIR);

			// Create test tasks with different statuses
			await core.createTask(
				{
					id: "task-1",
					title: "Todo Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "A task in todo",
				},
				false,
			);

			await core.createTask(
				{
					id: "task-2",
					title: "Progress Task",
					status: "In Progress",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "A task in progress",
				},
				false,
			);

			await core.createTask(
				{
					id: "task-3",
					title: "Done Task",
					status: "Done",
					assignee: [],
					createdDate: "2025-06-08",
					labels: [],
					dependencies: [],
					rawContent: "A completed task",
				},
				false,
			);

			const tasks = await core.fs.listTasks();
			expect(tasks).toHaveLength(3);

			const config = await core.fs.loadConfig();
			const statuses = config?.statuses || [];
			expect(statuses).toEqual(["To Do", "In Progress", "Done"]);

			// Test the kanban board generation
			const { generateKanbanBoardWithMetadata } = await import("../../src/features/tasks/services/board.ts");
			const board = generateKanbanBoardWithMetadata(tasks, statuses, "Test Project");

			// Verify board contains all statuses and tasks (now on separate lines)
			expect(board).toContain("To Do");
			expect(board).toContain("In Progress");
			expect(board).toContain("Done");
			expect(board).toContain("TASK-1");
			expect(board).toContain("Todo Task");
			expect(board).toContain("TASK-2");
			expect(board).toContain("Progress Task");
			expect(board).toContain("TASK-3");
			expect(board).toContain("Done Task");

			// Verify board structure (now includes metadata header)
			const lines = board.split("\n");
			expect(board).toContain("# Kanban Board Export");
			expect(board).toContain("To Do");
			expect(board).toContain("In Progress");
			expect(board).toContain("Done");
			expect(board).toContain("|"); // Table structure
			expect(lines.length).toBeGreaterThan(5); // Should have content rows
		});

		it("should handle empty project with default statuses", async () => {
			const core = new Core(TEST_DIR);

			const tasks = await core.fs.listTasks();
			expect(tasks).toHaveLength(0);

			const config = await core.fs.loadConfig();
			const statuses = config?.statuses || [];

			const { generateKanbanBoardWithMetadata } = await import("../../src/features/tasks/services/board.ts");
			const board = generateKanbanBoardWithMetadata(tasks, statuses, "Test Project");

			// Should return board with metadata, configured status columns, and empty-state message
			expect(board).toContain("# Kanban Board Export");
			expect(board).toContain("| To Do | In Progress | Done |");
			expect(board).toContain("No tasks found");
		});

		it("should default to view when no subcommand is provided", async () => {
			const core = new Core(TEST_DIR);

			await core.createTask(
				{
					id: "task-99",
					title: "Default Cmd Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-10",
					labels: [],
					dependencies: [],
					rawContent: "test",
				},
				false,
			);

			const resultDefault = await $`bun ${["src/app/cli.ts", "board"]}`.cwd(TEST_DIR).quiet().nothrow();
			const resultView = await $`bun ${["src/app/cli.ts", "board", "view"]}`.cwd(TEST_DIR).quiet().nothrow();

			expect(resultDefault.stdout.toString()).toBe(resultView.stdout.toString());
		});

		it("should export kanban board to file", async () => {
			const core = new Core(TEST_DIR);

			// Create test tasks
			await core.createTask(
				{
					id: "task-1",
					title: "Export Test Task",
					status: "To Do",
					assignee: [],
					createdDate: "2025-06-09",
					labels: [],
					dependencies: [],
					rawContent: "Testing board export",
				},
				false,
			);

			const { exportKanbanBoardToFile } = await import("../../src/app/index.ts");
			const outputPath = join(TEST_DIR, "test-export.md");
			const tasks = await core.fs.listTasks();
			const config = await core.fs.loadConfig();
			const statuses = config?.statuses || [];

			await exportKanbanBoardToFile(tasks, statuses, outputPath, "TestProject");

			// Verify file was created and contains expected content
			const content = await Bun.file(outputPath).text();
			expect(content).toContain("To Do");
			expect(content).toContain("TASK-1");
			expect(content).toContain("Export Test Task");
			expect(content).toContain("# Kanban Board Export (powered by DevKit)");
			expect(content).toContain("Project: TestProject");

			// Test overwrite behavior
			await exportKanbanBoardToFile(tasks, statuses, outputPath, "TestProject");
			const overwrittenContent = await Bun.file(outputPath).text();
			const occurrences = overwrittenContent.split("TASK-1").length - 1;
			expect(occurrences).toBe(1); // Should appear once after overwrite
		});

		it("appends after existing README sections and refreshes only the marked board", async () => {
			const file = Bun.file(join(TEST_DIR, "README.md"));
			const original = "# Project\n\n## License\n\nKeep this section.\n";
			await Bun.write(file, original);
			await $`bun ${CLI_PATH} board export --readme`.cwd(TEST_DIR).quiet();
			const first = await file.text();
			expect(first.startsWith(original)).toBe(true);
			expect(first).toContain("<!-- BOARD_END -->");
			await Bun.write(file, `${first}\nFooter`);
			await $`bun ${CLI_PATH} board export --readme`.cwd(TEST_DIR).quiet();
			const updated = await file.text();
			expect(updated.split("<!-- BOARD_START -->")).toHaveLength(2);
			expect(updated.startsWith(original)).toBe(true);
			expect(updated.endsWith("<!-- BOARD_END -->\nFooter")).toBe(true);
		});

		it("should export the board to an absolute path outside the project and a relative path inside it", async () => {
			const outsideDir = createUniqueTestDir("test-board-export-outside");
			try {
				const absolutePath = join(outsideDir, "out", "board.md");
				const absolute = await $`bun ${CLI_PATH} board export ${absolutePath} --force`.cwd(TEST_DIR).quiet().nothrow();
				expect(absolute.exitCode).toBe(0);
				expect(absolute.stdout.toString()).toContain(`Exported board to ${absolutePath}`);
				expect(await Bun.file(absolutePath).exists()).toBe(true);
				expect(await Bun.file(join(TEST_DIR, absolutePath)).exists()).toBe(false);

				const relative = await $`bun ${CLI_PATH} board export reports/board.md --force`.cwd(TEST_DIR).quiet().nothrow();
				expect(relative.exitCode).toBe(0);
				expect(await Bun.file(join(TEST_DIR, "reports", "board.md")).exists()).toBe(true);
			} finally {
				await safeCleanup(outsideDir);
			}
		});
	});
});
