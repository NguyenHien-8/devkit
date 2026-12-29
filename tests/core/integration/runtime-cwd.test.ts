import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAssignees, getLabels, getStatuses, getTaskIds } from "../../../src/app/cli/completions/data-providers.ts";
import { Core, createRuntimeCore } from "../../../src/app/devkit.ts";
import { DEVKIT_CWD_ENV } from "../../../src/infrastructure/system/runtime-cwd.ts";
import { initializeTestProject } from "../support/test-utils.ts";

describe("resolveRuntimeCwd", () => {
	let testDir: string;
	let originalCwd: string;
	let originalDevKitCwd: string | undefined;

	beforeEach(async () => {
		testDir = await mkdtemp(join(tmpdir(), "devkit-runtime-cwd-"));
		originalCwd = process.cwd();
		originalDevKitCwd = process.env[DEVKIT_CWD_ENV];
		delete process.env[DEVKIT_CWD_ENV];
		process.chdir(testDir);
	});

	afterEach(async () => {
		process.chdir(originalCwd);
		if (originalDevKitCwd === undefined) {
			delete process.env[DEVKIT_CWD_ENV];
		} else {
			process.env[DEVKIT_CWD_ENV] = originalDevKitCwd;
		}
		await rm(testDir, { recursive: true, force: true });
	});

	async function expectCanonicalPath(actualPath: string, expectedPath: string): Promise<void> {
		const [actualCanonical, expectedCanonical] = await Promise.all([realpath(actualPath), realpath(expectedPath)]);
		expect(actualCanonical).toBe(expectedCanonical);
	}

	describe("createRuntimeCore", () => {
		it("binds the Core to process.cwd() when no override is provided", async () => {
			const core = await createRuntimeCore();

			await expectCanonicalPath(core.filesystem.rootDir, testDir);
		});

		it("binds the Core to DEVKIT_CWD when the override is provided", async () => {
			const projectDir = join(testDir, "workspace", "project");
			await mkdir(projectDir, { recursive: true });
			process.env[DEVKIT_CWD_ENV] = projectDir;

			const core = await createRuntimeCore();

			await expectCanonicalPath(core.filesystem.rootDir, projectDir);
		});

		it("ascends to the project root when DEVKIT_CWD points at a subdirectory", async () => {
			const projectDir = join(testDir, "project");
			const nestedDir = join(projectDir, "packages", "web", "src");
			await initializeTestProject(new Core(projectDir), "Nested Override Project");
			await mkdir(nestedDir, { recursive: true });
			process.env[DEVKIT_CWD_ENV] = nestedDir;

			const core = await createRuntimeCore();

			await expectCanonicalPath(core.filesystem.rootDir, projectDir);
		});

		it("ascends to the project root from a subdirectory of process.cwd()", async () => {
			const projectDir = join(testDir, "project");
			const nestedDir = join(projectDir, "docs", "guides");
			await initializeTestProject(new Core(projectDir), "Nested Cwd Project");
			await mkdir(nestedDir, { recursive: true });
			process.chdir(nestedDir);

			const core = await createRuntimeCore();

			await expectCanonicalPath(core.filesystem.rootDir, projectDir);
		});

		it("stays on the resolved directory when no project is found", async () => {
			const nestedDir = join(testDir, "no-project", "nested");
			await mkdir(nestedDir, { recursive: true });
			process.env[DEVKIT_CWD_ENV] = nestedDir;

			const core = await createRuntimeCore();

			await expectCanonicalPath(core.filesystem.rootDir, nestedDir);
		});

		it("fails closed when DEVKIT_CWD points at a missing directory", async () => {
			process.env[DEVKIT_CWD_ENV] = join(testDir, "missing");

			await expect(createRuntimeCore()).rejects.toThrow(`Invalid directory from ${DEVKIT_CWD_ENV}`);
		});
	});

	describe("shell completion data providers", () => {
		it("reads the parent project when DEVKIT_CWD points at a subdirectory", async () => {
			const projectDir = join(testDir, "project");
			const nestedDir = join(projectDir, "packages", "cli");
			const core = new Core(projectDir);
			await initializeTestProject(core, "Completion Project");
			await mkdir(nestedDir, { recursive: true });
			await core.createTaskFromInput({ title: "Completion task", labels: ["ui"], assignee: ["@alex"] });
			process.env[DEVKIT_CWD_ENV] = nestedDir;

			expect(await getTaskIds()).toEqual(["TASK-1"]);
			expect(await getLabels()).toEqual(["ui"]);
			expect(await getAssignees()).toEqual(["@alex"]);
		});

		it("degrades to static fallbacks when no project is found", async () => {
			const nestedDir = join(testDir, "no-project", "nested");
			await mkdir(nestedDir, { recursive: true });
			process.env[DEVKIT_CWD_ENV] = nestedDir;

			expect(await getTaskIds()).toEqual([]);
			expect(await getStatuses()).toEqual(["To Do", "In Progress", "Done"]);
		});

		it("degrades to static fallbacks when DEVKIT_CWD is invalid", async () => {
			process.env[DEVKIT_CWD_ENV] = join(testDir, "missing");

			expect(await getTaskIds()).toEqual([]);
			expect(await getStatuses()).toEqual(["To Do", "In Progress", "Done"]);
		});
	});
});
