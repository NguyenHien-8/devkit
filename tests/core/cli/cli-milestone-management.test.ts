import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../../src/app/index.ts";
import { MilestoneHandlers } from "../../../src/features/milestones/services/milestones.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { createUniqueTestDir, initializeTestProject, safeCleanup } from "../support/test-utils.ts";

const cliPath = getTestCliPath();

let TEST_DIR: string;
let cleanupDirs: string[];

function normalizeRenamePaths(text: string): string {
	return text
		.trim()
		.replace(/Renamed milestone file: [^\n]+ -> [^\n]+/g, "Renamed milestone file: <source> -> <target>");
}

async function setupProject(dir: string, projectName: string): Promise<Core> {
	await rm(dir, { recursive: true, force: true });
	await mkdir(dir, { recursive: true });
	await $`git init -b main`.cwd(dir).quiet();

	const core = new Core(dir);
	await initializeTestProject(core, projectName);
	return core;
}

/** Run `devkit <args>` in the test project and return what a caller of the CLI sees. */
async function devkit(...args: string[]): Promise<{ exitCode: number; stdout: string; stderr: string }> {
	const result = await $`bun ${[cliPath, ...args]}`.cwd(TEST_DIR).quiet().nothrow();
	return { exitCode: result.exitCode, stdout: result.stdout.toString(), stderr: result.stderr.toString() };
}

/** Store a title or an unknown milestone in a task file, as older versions did, instead of a milestone ID. */
async function storeMilestoneText(core: Core, taskId: string, milestone: string): Promise<void> {
	const task = await core.filesystem.loadTask(taskId);
	if (!task) throw new Error(`Expected ${taskId} to exist`);
	await core.filesystem.saveTask({ ...task, milestone });
}

describe("CLI milestone management", () => {
	beforeEach(async () => {
		TEST_DIR = createUniqueTestDir("test-cli-milestone-management");
		cleanupDirs = [TEST_DIR];
		await setupProject(TEST_DIR, "CLI Milestone Management Project");
	});

	afterEach(async () => {
		for (const dir of cleanupDirs) {
			await safeCleanup(dir);
		}
	});

	it("adds milestone files with descriptions and rejects duplicate aliases", async () => {
		const core = new Core(TEST_DIR);
		const description = "Custom release scope\n\n### Release checks\n\nKeep inline##text and the literal ## marker.";

		const add = await $`bun ${cliPath} milestone add "Release CLI" --description ${description}`.cwd(TEST_DIR).quiet();

		expect(add.exitCode).toBe(0);
		expect(add.stdout.toString()).toContain('Created milestone "Release CLI" (m-0).');

		const milestones = await core.filesystem.listMilestones();
		expect(milestones).toHaveLength(1);
		expect(milestones[0]?.title).toBe("Release CLI");
		expect(milestones[0]?.description).toBe(description);

		const duplicate = await $`bun ${cliPath} milestone add " release cli "`.cwd(TEST_DIR).quiet().nothrow();
		const duplicateOutput = duplicate.stdout.toString() + duplicate.stderr.toString();

		expect(duplicate.exitCode).toBe(1);
		expect(duplicateOutput).toContain(
			'Milestone alias conflict: "release cli" matches existing milestone "Release CLI" (m-0).',
		);
	});

	it("numbers a new milestone after the milestones on another branch, also when they are archived", async () => {
		const commitAll = async (message: string) => {
			await $`git add -A`.cwd(TEST_DIR).quiet();
			await $`git commit -m ${message}`.cwd(TEST_DIR).quiet();
		};
		await commitAll("Set up the project");
		await $`git switch -c one`.cwd(TEST_DIR).quiet();
		expect((await devkit("milestone", "add", "Release 1.0")).stdout).toContain("(m-0)");
		expect((await devkit("milestone", "add", "Beta")).stdout).toContain("(m-1)");
		await devkit("milestone", "archive", "Beta");
		await commitAll("Plan two milestones");

		await $`git switch -c two main`.cwd(TEST_DIR).quiet();
		expect(await new Core(TEST_DIR).filesystem.listMilestones()).toEqual([]);

		expect((await devkit("milestone", "add", "Redesign")).stdout).toBe('Created milestone "Redesign" (m-2).\n');
	});

	it("auto-commits added milestone files when autoCommit is enabled", async () => {
		const core = new Core(TEST_DIR);
		const config = await core.filesystem.loadConfig();
		if (!config) {
			throw new Error("Expected test project config to exist");
		}
		config.autoCommit = true;
		await core.filesystem.saveConfig(config);
		await core.ensureConfigLoaded();

		await $`git add .`.cwd(TEST_DIR).quiet();
		await $`git commit -m "baseline"`.cwd(TEST_DIR).quiet();

		const add = await $`bun ${cliPath} milestone add "Committed Release"`.cwd(TEST_DIR).quiet();

		expect(add.exitCode).toBe(0);
		expect(add.stdout.toString()).toContain('Created milestone "Committed Release" (m-0).');
		expect((await core.git.getStatus()).trim()).toBe("");
		expect(await core.git.getLastCommitMessage()).toContain("devkit: Add milestone m-0");
	});

	it("renames milestones and updates local task references by default", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Release A" --plain`.cwd(TEST_DIR).quiet();
		await storeMilestoneText(core, "task-1", "Release A");

		const rename = await $`bun ${cliPath} milestone rename "Release A" "Release Prime"`.cwd(TEST_DIR).quiet();

		expect(rename.exitCode).toBe(0);
		expect(rename.stdout.toString()).toContain('Renamed milestone "Release A" (m-0) → "Release Prime" (m-0).');
		expect(rename.stdout.toString()).toContain("Updated 1 local task: TASK-1");

		const task = await core.filesystem.loadTask("task-1");
		expect(task?.milestone).toBe("m-0");

		const milestones = await core.filesystem.listMilestones();
		expect(milestones[0]?.title).toBe("Release Prime");
	});

	it("supports disabling task updates during milestone rename", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Legacy Release"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Legacy task" --milestone "Legacy Release" --plain`.cwd(TEST_DIR).quiet();
		await storeMilestoneText(core, "task-1", "Legacy Release");

		const rename = await $`bun ${cliPath} milestone rename "Legacy Release" "Renamed Release" --no-update-tasks`
			.cwd(TEST_DIR)
			.quiet();

		expect(rename.exitCode).toBe(0);
		expect(rename.stdout.toString()).toContain("Skipped updating tasks (updateTasks=false).");

		const task = await core.filesystem.loadTask("task-1");
		expect(task?.milestone).toBe("Legacy Release");
	});

	it("shows the milestone title with its ID in plain task and draft views", async () => {
		const core = new Core(TEST_DIR);
		const plainView = async (...args: string[]) =>
			(await $`bun ${cliPath} ${args} --plain`.cwd(TEST_DIR).quiet()).stdout.toString();

		await core.createMilestone("Release 1.0");
		await core.createMilestone("Beta");
		await core.createTaskFromInput({ title: "Ship it", milestone: "Release 1.0" });
		await core.createTaskFromInput({ title: "Try it", milestone: "Beta" });
		await core.createTaskFromInput({ title: "Lost milestone" });
		await storeMilestoneText(core, "task-3", "m-9");
		await core.createTaskFromInput({ title: "Plan it", status: "Draft", milestone: "Release 1.0" });

		expect(await plainView("task", "view", "TASK-1")).toContain("Milestone: Release 1.0 (m-0)");
		expect(await plainView("draft", "view", "DRAFT-1")).toContain("Milestone: Release 1.0 (m-0)");
		expect(await plainView("task", "view", "TASK-3")).toContain("Milestone: m-9\n");

		// The task stores the ID, so a rename shows up in the view without rewriting the task file.
		const taskFile = (await core.filesystem.loadTask("task-1"))?.filePath ?? "";
		const storedTask = await Bun.file(taskFile).text();
		await $`bun ${cliPath} milestone rename m-0 "Release 2.0"`.cwd(TEST_DIR).quiet();
		expect(await Bun.file(taskFile).text()).toBe(storedTask);
		expect(await plainView("task", "view", "TASK-1")).toContain("Milestone: Release 2.0 (m-0)");

		await $`bun ${cliPath} milestone archive Beta`.cwd(TEST_DIR).quiet();
		expect(await plainView("task", "view", "TASK-2")).toContain("Milestone: Beta (m-1)");

		const viewJson = await $`bun ${cliPath} task view TASK-1 --json`.cwd(TEST_DIR).quiet();
		expect(viewJson.json().task.milestone).toBe("m-0");
		const listJson = await $`bun ${cliPath} task list --json`.cwd(TEST_DIR).quiet();
		const listed = listJson.json().tasks.find((task: { id: string }) => task.id === "TASK-1");
		expect(listed.milestone).toBe("m-0");
	});

	it("removes milestones and clears matching task values by default", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Release A" --plain`.cwd(TEST_DIR).quiet();

		const clear = await $`bun ${cliPath} milestone remove "Release A"`.cwd(TEST_DIR).quiet();

		expect(clear.exitCode).toBe(0);
		expect(clear.stdout.toString()).toContain("Cleared milestone for 1 local task: TASK-1");
		expect((await core.filesystem.loadTask("task-1"))?.milestone).toBeUndefined();
	});

	it("removes milestones and keeps task values when requested", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Keep Value"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Keep Value" --plain`.cwd(TEST_DIR).quiet();

		const keep = await $`bun ${cliPath} milestone remove "Keep Value" --task-handling keep`.cwd(TEST_DIR).quiet();

		expect(keep.exitCode).toBe(0);
		expect(keep.stdout.toString()).toContain("Kept task milestone values unchanged (taskHandling=keep).");
		expect((await core.filesystem.loadTask("task-1"))?.milestone).toBe("m-0");
	});

	it("removes milestones and reassigns matching task values when requested", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} milestone add "Release B"`.cwd(TEST_DIR).quiet();
		await $`bun ${cliPath} task create "Task A" --milestone "Release A" --plain`.cwd(TEST_DIR).quiet();

		const reassign =
			await $`bun ${cliPath} milestone remove "Release A" --task-handling reassign --reassign-to "Release B"`
				.cwd(TEST_DIR)
				.quiet();

		expect(reassign.exitCode).toBe(0);
		expect(reassign.stdout.toString()).toContain('Removed milestone "Release A" (m-0).');
		expect(reassign.stdout.toString()).toContain('Reassigned 1 local task to "Release B" (m-1): TASK-1');
		expect((await core.filesystem.loadTask("task-1"))?.milestone).toBe("m-1");
	});

	it("validates remove task-handling flags and required reassign targets", async () => {
		await $`bun ${cliPath} milestone add "Release A"`.cwd(TEST_DIR).quiet();

		const invalid = await $`bun ${cliPath} milestone remove "Release A" --task-handling punt`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();
		const missingTarget = await $`bun ${cliPath} milestone remove "Release A" --task-handling reassign`
			.cwd(TEST_DIR)
			.quiet()
			.nothrow();

		expect(invalid.exitCode).toBe(1);
		expect(invalid.stderr.toString()).toContain("Invalid task handling: punt. Valid values are: clear, keep, reassign");
		expect(missingTarget.exitCode).toBe(1);
		expect(missingTarget.stderr.toString()).toContain("reassignTo is required when taskHandling is reassign.");
	});

	it("documents milestone command schemas in help output", async () => {
		const helpByCommand = new Map([
			["list", await $`bun ${cliPath} milestone list --help`.cwd(TEST_DIR).text()],
			["add", await $`bun ${cliPath} milestone add --help`.cwd(TEST_DIR).text()],
			["rename", await $`bun ${cliPath} milestone rename --help`.cwd(TEST_DIR).text()],
			["remove", await $`bun ${cliPath} milestone remove --help`.cwd(TEST_DIR).text()],
			["archive", await $`bun ${cliPath} milestone archive --help`.cwd(TEST_DIR).text()],
			["restore", await $`bun ${cliPath} milestone restore --help`.cwd(TEST_DIR).text()],
			["delete", await $`bun ${cliPath} milestone delete --help`.cwd(TEST_DIR).text()],
		]);

		for (const [command, help] of helpByCommand) {
			expect(help).not.toContain("Input schema:");
			expect(help).toContain("Examples:");
			if (command !== "list") {
				expect(help).toContain("Arguments:");
			}
		}

		expect(helpByCommand.get("list")?.replace(/\s+/g, " ")).toContain(
			"list archived milestones instead of active ones",
		);
		expect(helpByCommand.get("rename")?.replace(/\s+/g, " ")).toContain(
			"do not update local tasks that reference the milestone",
		);
		expect(helpByCommand.get("remove")?.replace(/\s+/g, " ")).toContain(
			"how to handle matching tasks: clear, keep, or reassign",
		);
		expect(helpByCommand.get("remove")?.replace(/\s+/g, " ")).toContain("--reassign-to <milestone>");
		// Remove archives the milestone, so its help points to the commands that act on the archive.
		expect(helpByCommand.get("remove")).toContain("devkit milestone restore");
		expect(helpByCommand.get("remove")).toContain("devkit milestone delete");
	});

	it("matches core milestone handler output and structured results for shared mutation operations", async () => {
		const coreDir = createUniqueTestDir("test-cli-milestone-core-parity");
		cleanupDirs.push(coreDir);
		const otherCore = await setupProject(coreDir, "Core Milestone Parity Project");
		const handlers = new MilestoneHandlers(otherCore);

		const cliAdd = await $`bun ${cliPath} milestone add "Parity A"`.cwd(TEST_DIR).quiet();
		const coreAdd = await handlers.addMilestone({ name: "Parity A" });
		expect(coreAdd.milestone.title).toBe("Parity A");
		expect(cliAdd.stdout.toString().trim()).toBe(coreAdd.message.trim());

		const cliRename = await $`bun ${cliPath} milestone rename "Parity A" "Parity B"`.cwd(TEST_DIR).quiet();
		const coreRename = await handlers.renameMilestone({ from: "Parity A", to: "Parity B" });
		expect(coreRename.milestone.title).toBe("Parity B");
		expect(coreRename.previousTitle).toBe("Parity A");
		expect(normalizeRenamePaths(cliRename.stdout.toString())).toBe(normalizeRenamePaths(coreRename.message));

		const cliRemove = await $`bun ${cliPath} milestone remove "Parity B" --task-handling keep`.cwd(TEST_DIR).quiet();
		const coreRemove = await handlers.removeMilestone({ name: "Parity B", taskHandling: "keep" });
		expect(coreRemove.taskHandling).toBe("keep");
		expect(cliRemove.stdout.toString().trim()).toBe(coreRemove.message.trim());
	});

	it("lists, restores, and permanently deletes archived milestones with alias collision and active guards", async () => {
		const core = new Core(TEST_DIR);

		await $`bun ${cliPath} milestone add "Release Alpha" --due-date 2026-10-15`.cwd(TEST_DIR).quiet();
		const deleteActive = await $`bun ${cliPath} milestone delete m-0`.cwd(TEST_DIR).quiet().nothrow();
		expect(deleteActive.exitCode).toBe(1);
		expect(deleteActive.stderr.toString()).toContain("archive it before deleting");

		const archive = await $`bun ${cliPath} milestone archive m-0`.cwd(TEST_DIR).quiet();
		expect(archive.exitCode).toBe(0);

		const listArchived = await $`bun ${cliPath} milestone list --archived`.cwd(TEST_DIR).quiet();
		expect(listArchived.exitCode).toBe(0);
		expect(listArchived.stdout.toString()).toContain("Archived milestones (1):");
		expect(listArchived.stdout.toString()).toContain("m-0: Release Alpha, due 2026-10-15");

		// Reusing the archived title on an active milestone prevents restoring until the conflict clears.
		await $`bun ${cliPath} milestone add "Release Alpha"`.cwd(TEST_DIR).quiet();
		const restoreConflict = await $`bun ${cliPath} milestone restore m-0`.cwd(TEST_DIR).quiet().nothrow();
		expect(restoreConflict.exitCode).toBe(1);
		expect(restoreConflict.stderr.toString()).toContain("Milestone alias conflict");

		await $`bun ${cliPath} milestone rename m-1 "Release Beta"`.cwd(TEST_DIR).quiet();
		const restore = await $`bun ${cliPath} milestone restore m-0`.cwd(TEST_DIR).quiet();
		expect(restore.exitCode).toBe(0);
		expect(restore.stdout.toString()).toContain('Restored milestone "Release Alpha" (m-0).');
		expect((await core.filesystem.listMilestones()).map((m) => m.id)).toEqual(["m-0", "m-1"]);

		await $`bun ${cliPath} milestone archive m-0`.cwd(TEST_DIR).quiet();
		const del = await $`bun ${cliPath} milestone delete m-0`.cwd(TEST_DIR).quiet();
		expect(del.exitCode).toBe(0);
		expect(del.stdout.toString()).toContain('Deleted archived milestone "Release Alpha" (m-0).');
		expect(await core.filesystem.listArchivedMilestones()).toHaveLength(0);
	});

	describe("saving a milestone that does not exist", () => {
		const unknownMilestone = (value: string) =>
			`Milestone "${value}" was not found in this project. Run 'devkit milestone list' to see the existing milestones, or 'devkit milestone add "<title>"' to create one.`;

		it("refuses to create a task or draft with it and writes nothing", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "Beta");

			const task = await devkit("task", "create", "Typo", "-m", "m-77");
			const draft = await devkit("task", "create", "Typo", "--draft", "-m", "Betta");

			expect(task).toEqual({ exitCode: 1, stdout: "", stderr: `${unknownMilestone("m-77")}\n` });
			expect(draft).toEqual({ exitCode: 1, stdout: "", stderr: `${unknownMilestone("Betta")}\n` });
			expect(await core.filesystem.listTasks()).toEqual([]);
			expect(await core.filesystem.listDrafts()).toEqual([]);
		});

		it("refuses to edit a task or draft with it and writes nothing", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "Beta");
			await devkit("task", "create", "On the board", "-m", "Beta");
			await devkit("task", "create", "Idea", "--draft", "-m", "Beta");
			const files = [
				(await core.filesystem.loadTask("task-1"))?.filePath ?? "",
				(await core.filesystem.loadDraft("draft-1"))?.filePath ?? "",
			];
			const readFiles = () => Promise.all(files.map((file) => Bun.file(file).text()));
			const before = await readFiles();

			for (const [command, id] of [
				["task", "1"],
				["draft", "1"],
			] as const) {
				const edit = await devkit(command, "edit", id, "-m", "m-77", "--priority", "high");
				expect(edit.exitCode).toBe(1);
				expect(edit.stderr).toContain(unknownMilestone("m-77"));
			}
			expect(await readFiles()).toEqual(before);
		});

		it("refuses a shared milestone ID even when only one file has the requested title", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "January");
			await devkit("task", "create", "Existing");
			await writeFile(
				join(TEST_DIR, "devkit", "milestones", "m-0 - february.md"),
				"---\nid: m-0\ntitle: February\n---\n",
			);
			const byId = await devkit("task", "create", "Which month", "-m", "m-0");
			const byTitle = await devkit("task", "edit", "1", "--title", "Changed", "-m", "January");
			for (const result of [byId, byTitle]) {
				expect(result.exitCode).toBe(1);
				expect(result.stderr).toContain("m-0");
			}
			expect((await core.fs.listTasks()).map((task) => task.title)).toEqual(["Existing"]);
		});

		it("names the milestones that share a title, and accepts the ID of one of them", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "Beta");
			// `milestone add` refuses a second Beta, but a merge can bring in a file with the same title.
			await writeFile(join(TEST_DIR, "devkit", "milestones", "m-5 - beta.md"), "---\nid: m-5\ntitle: Beta\n---\n");

			const byTitle = await devkit("task", "create", "Which Beta", "-m", "beta");
			expect(byTitle.exitCode).toBe(1);
			expect(byTitle.stderr).toBe(
				'Several milestones have the title "beta": m-0, m-5. Use the ID of the one you mean.\n',
			);

			expect((await devkit("task", "create", "This Beta", "-m", "5")).exitCode).toBe(0);
			expect((await core.filesystem.listTasks()).map((task) => task.milestone)).toEqual(["m-5"]);
		});

		it("keeps a stored one through other edits, and lets it be cleared or replaced", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "Beta");
			await devkit("task", "create", "Old typo");
			await storeMilestoneText(core, "task-1", "m-77");
			const storedMilestone = async () => (await core.filesystem.loadTask("task-1"))?.milestone;

			expect((await devkit("task", "edit", "1", "--title", "Old task")).exitCode).toBe(0);
			expect(await storedMilestone()).toBe("m-77");

			expect((await devkit("task", "edit", "1", "-m", "Beta")).exitCode).toBe(0);
			expect(await storedMilestone()).toBe("m-0");

			await storeMilestoneText(core, "task-1", "m-77");
			expect((await devkit("task", "edit", "1", "--clear-milestone")).exitCode).toBe(0);
			expect(await storedMilestone()).toBeUndefined();
		});
	});

	it("puts the milestone and its tasks back when a rename cannot be committed", async () => {
		const core = new Core(TEST_DIR);
		const config = await core.filesystem.loadConfig();
		if (!config) throw new Error("Expected test project config to exist");
		await core.filesystem.saveConfig({ ...config, autoCommit: true });
		await devkit("milestone", "add", "Beta");
		await devkit("task", "create", "Names it by title", "-m", "Beta");
		await storeMilestoneText(core, "task-1", "Beta");
		await $`git add -A`.cwd(TEST_DIR).quiet();
		await $`git commit -m "Set up the project"`.cwd(TEST_DIR).quiet();
		await writeFile(join(TEST_DIR, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });

		const rename = await devkit("milestone", "rename", "Beta", "Gamma");

		expect(rename.exitCode).toBe(1);
		expect(rename.stderr).toBe('Failed while finalizing milestone rename "Beta".\n');
		expect((await core.filesystem.listMilestones()).map((milestone) => milestone.title)).toEqual(["Beta"]);
		expect((await core.filesystem.loadTask("task-1"))?.milestone).toBe("Beta");
	});

	describe("deleting a milestone that tasks and drafts name", () => {
		/** The stored milestone of every task and draft, active or not, by record ID; null when it has none. */
		async function storedMilestones(core: Core): Promise<Record<string, string | null>> {
			const { activeTasks, archivedTasks } = await core.filesystem.readWorkingCopyTaskLists();
			const drafts = [...(await core.filesystem.listDrafts()), ...(await core.filesystem.listArchivedDrafts())];
			const records = [...activeTasks, ...archivedTasks, ...drafts];
			return Object.fromEntries(records.map((record) => [record.id, record.milestone ?? null]));
		}

		it("removes it from every task and draft that names it by ID or title, so a new milestone with its ID starts empty", async () => {
			const core = new Core(TEST_DIR);
			await core.createMilestone("Beta 2");
			await core.createMilestone("Beta");
			await core.createTaskFromInput({ title: "On the board", milestone: "Beta" });
			await core.createTaskFromInput({ title: "Finished", milestone: "Beta", status: "Done" });
			expect(await core.archiveTask("TASK-2")).toBe(true);
			await core.createTaskFromInput({ title: "Parked", milestone: "Beta" });
			expect(await core.archiveTask("TASK-3")).toBe(true);
			await core.createTaskFromInput({ title: "Older file" });
			await storeMilestoneText(core, "task-4", "Beta");
			await core.createTaskFromInput({ title: "Similar title", milestone: "Beta 2" });
			await core.createTaskFromInput({ title: "Idea", status: "Draft", milestone: "Beta" });
			await core.createTaskFromInput({ title: "Shelved idea", status: "Draft", milestone: "Beta" });
			expect(await core.archiveDraft("DRAFT-2")).toBe(true);
			await devkit("milestone", "archive", "Beta");

			const deleted = await devkit("milestone", "delete", "Beta");

			expect(deleted.exitCode).toBe(0);
			expect(deleted.stdout).toBe(
				'Deleted archived milestone "Beta" (m-1).\nRemoved references to m-1 from TASK-1, TASK-4, TASK-2, TASK-3, DRAFT-1, DRAFT-2\n',
			);
			expect(await storedMilestones(core)).toEqual({
				"TASK-1": null,
				"TASK-2": null,
				"TASK-3": null,
				"TASK-4": null,
				"TASK-5": "m-0",
				"DRAFT-1": null,
				"DRAFT-2": null,
			});
			expect((await devkit("milestone", "add", "Delta")).stdout).toContain('Created milestone "Delta" (m-1).');
			expect((await devkit("task", "list", "-m", "Delta", "--plain")).stdout).not.toContain("TASK-");
		});

		it("leaves a stored title that names an active milestone of the same name", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "Beta");
			await devkit("task", "create", "Planned for the old Beta", "-m", "Beta");
			await devkit("milestone", "archive", "m-0");
			await devkit("milestone", "add", "Beta");
			await devkit("task", "create", "Planned for the new Beta");
			await storeMilestoneText(core, "task-2", "Beta");
			const active = await devkit("task", "list", "-m", "Beta", "--plain");
			expect(active.stdout).toContain("Planned for the new Beta");
			expect(active.stdout).not.toContain("Planned for the old Beta");
			const byId = await devkit("task", "list", "-m", "m-1", "--plain");
			expect(byId.stdout).toBe(active.stdout);

			const deleted = await devkit("milestone", "delete", "m-0");

			expect(deleted.stdout).toBe('Deleted archived milestone "Beta" (m-0).\nRemoved references to m-0 from TASK-1\n');
			expect(await storedMilestones(core)).toEqual({ "TASK-1": null, "TASK-2": "Beta" });
		});

		it("keeps tasks that name a milestone still holding the deleted milestone's ID", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "Beta");
			await devkit("task", "create", "Planned for Beta", "-m", "Beta");
			// A merge can bring in a second file with the same ID, for example from a clone that was not pushed yet.
			await writeFile(
				join(TEST_DIR, "devkit", "archive", "milestones", "m-0 - other.md"),
				'---\nid: m-0\ntitle: "Other"\n---\n\n## Description\n\nMilestone: Other\n',
			);
			await devkit("task", "create", "Planned for Other");
			await storeMilestoneText(core, "task-2", "Other");
			await devkit("task", "create", "Planned for Beta by title");
			await storeMilestoneText(core, "task-3", "Beta");

			const deleted = await devkit("milestone", "delete", "Other");

			expect(deleted.stdout).toBe('Deleted archived milestone "Other" (m-0).\nRemoved references to m-0 from TASK-2\n');
			expect(await storedMilestones(core)).toEqual({ "TASK-1": "m-0", "TASK-2": null, "TASK-3": "Beta" });
		});

		it("deletes the named archived file when two archived milestones share an ID", async () => {
			const core = new Core(TEST_DIR);
			for (const title of ["Beta", "Other"]) {
				await writeFile(
					join(TEST_DIR, "devkit", "archive", "milestones", `m-0 - ${title}.md`),
					`---\nid: m-0\ntitle: "${title}"\n---\n\n## Description\n\nMilestone: ${title}\n`,
				);
			}
			const first = await core.filesystem.findArchivedMilestone("m-0");
			const remove = first?.milestone.title === "Beta" ? "Other" : "Beta";
			await devkit("task", "create", "Release work");
			await storeMilestoneText(core, "task-1", remove);

			const deleted = await devkit("milestone", "delete", remove);
			expect(deleted.stdout).toContain(`Deleted archived milestone "${remove}"`);
			expect(await core.filesystem.findArchivedMilestone(remove)).toBeNull();
			expect(await core.filesystem.findArchivedMilestone("m-0")).toEqual(first);
			expect(await storedMilestones(core)).toEqual({ "TASK-1": null });
		});

		it("commits the deletion and every task and draft it changed together", async () => {
			const core = new Core(TEST_DIR);
			await devkit("milestone", "add", "Beta");
			await devkit("task", "create", "On the board", "-m", "Beta");
			await devkit("task", "create", "Shelved idea", "--draft", "-m", "Beta");
			await devkit("draft", "archive", "1");
			await devkit("milestone", "archive", "Beta");
			// Commit the fixture once. Only the deletion needs to auto-commit.
			const config = await core.filesystem.loadConfig();
			if (!config) throw new Error("Expected test project config to exist");
			await core.filesystem.saveConfig({ ...config, autoCommit: true });
			await $`git add -A`.cwd(TEST_DIR).quiet();
			await $`git commit -m "Set up the project"`.cwd(TEST_DIR).quiet();

			const deleted = await devkit("milestone", "delete", "Beta");

			expect(deleted.exitCode).toBe(0);
			expect(await core.git.getLastCommitMessage()).toBe("devkit: Delete milestone m-0");
			const committed = (await $`git show --name-status --format= HEAD`.cwd(TEST_DIR).text()).trim().split("\n");
			expect(committed.sort()).toEqual([
				"D\tdevkit/archive/milestones/m-0 - beta.md",
				"M\tdevkit/archive/drafts/draft-1 - Shelved-idea.md",
				"M\tdevkit/tasks/task-1 - On-the-board.md",
			]);
			expect((await core.git.getStatus()).trim()).toBe("");
		});

		it("says the milestone was deleted when the commit fails, and keeps the cleaned tasks", async () => {
			const core = new Core(TEST_DIR);
			const config = await core.filesystem.loadConfig();
			if (!config) throw new Error("Expected test project config to exist");
			await core.filesystem.saveConfig({ ...config, autoCommit: true });
			await devkit("milestone", "add", "Beta");
			await devkit("task", "create", "On the board", "-m", "Beta");
			await devkit("milestone", "archive", "Beta");
			await $`git add -A`.cwd(TEST_DIR).quiet();
			await $`git commit -m "Set up the project"`.cwd(TEST_DIR).quiet();
			// Refuse staging the removal of the milestone file, after the delete has already happened.
			await $`git update-index --skip-worktree -- ${"devkit/archive/milestones/m-0 - beta.md"}`.cwd(TEST_DIR).quiet();

			const deleted = await devkit("milestone", "delete", "Beta");

			expect(deleted.exitCode).toBe(1);
			expect(deleted.stderr).toContain("Milestone m-0 was deleted, but committing the change failed");
			expect(await core.filesystem.listArchivedMilestones()).toEqual([]);
			expect(await storedMilestones(core)).toEqual({ "TASK-1": null });
			expect(await core.git.getLastCommitMessage()).toBe("Set up the project");
		});
	});
});
