import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { join } from "node:path";
import { $ } from "bun";
import { DevKitServer } from "../../src/app/api/index.ts";
import type { Core } from "../../src/app/devkit.ts";
import type { StatisticsSnapshot } from "../../src/features/statistics/domain/statistics-model.ts";
import type { Task } from "../../src/features/tasks/types/tasks.ts";
import type { ContentStore } from "../../src/infrastructure/cache/content-store.ts";
import { FileSystem } from "../../src/infrastructure/storage/operations.ts";
import { getTestCliPath } from "../support/test-cli.ts";
import { archiveTaskFile, createUniqueTestDir, safeCleanup, standaloneProjectOf } from "../support/test-utils.ts";

let testDir: string;
let filesystem: FileSystem;
let server: DevKitServer | null = null;
let serverPort = 0;
let auxiliaryWorktreeDir: string | null = null;

const createTask = (partial: Partial<Task>): Task => ({
	id: "TASK-1",
	title: "Statistics task",
	status: "To Do",
	assignee: [],
	createdDate: "2026-08-01",
	labels: [],
	dependencies: [],
	...partial,
});

function rootConfig(projectName: string, devkitDirectory: string): string {
	return [
		"devkit_data_version: v2.2.0",
		`project_name: "${projectName}"`,
		`devkit_directory: "${devkitDirectory}"`,
		'statuses: ["Queued", "Done"]',
		"labels: []",
		'priorities: ["Urgent", "Low"]',
		"date_format: YYYY-MM-DD",
		"remote_operations: false",
		"check_active_branches: false",
		'task_prefix: "TASK"',
		"",
	].join("\n");
}

async function requestStatistics(): Promise<StatisticsSnapshot> {
	const response = await fetch(`http://127.0.0.1:${serverPort}/api/statistics`);
	expect(response.status).toBe(200);
	const snapshot = (await response.json()) as StatisticsSnapshot;
	expect(snapshot.schemaVersion).toBe(2);
	for (const field of ["recentActivity", "projectHealth", "totalTasks", "statusCounts"])
		expect(snapshot).not.toHaveProperty(field);
	return snapshot;
}

async function startStatisticsServer(): Promise<void> {
	server = new DevKitServer(testDir);
	await server.start(0, false);
	serverPort = server.getPort() ?? 0;
	expect(serverPort).toBeGreaterThan(0);
}

async function restartWithStatisticsBranch(branchTask: Task): Promise<void> {
	await server?.stop();
	server = null;
	const config = await filesystem.loadConfig();
	if (!config) throw new Error("Expected statistics test config");
	await filesystem.saveConfig({ ...config, checkActiveBranches: true });

	await $`git init -b main`.cwd(testDir).quiet();
	await $`git add devkit`.cwd(testDir).quiet();
	await $`git commit -m "Add main statistics corpus"`.cwd(testDir).quiet();
	await $`git switch -c statistics-shadow`.cwd(testDir).quiet();
	await filesystem.saveTask(branchTask);
	await $`git add devkit`.cwd(testDir).quiet();
	await $`git commit -m "Add branch statistics task"`.cwd(testDir).quiet();
	await $`git switch main`.cwd(testDir).quiet();
	await startStatisticsServer();
}

async function addStatisticsBranchTask(task: Task): Promise<void> {
	auxiliaryWorktreeDir = createUniqueTestDir("server-statistics-worktree");
	await $`git worktree add ${auxiliaryWorktreeDir} statistics-shadow`.cwd(testDir).quiet();
	try {
		const branchFilesystem = new FileSystem(auxiliaryWorktreeDir);
		await branchFilesystem.saveTask(task);
		await $`git add devkit`.cwd(auxiliaryWorktreeDir).quiet();
		await $`git commit -m "Move statistics branch ref"`.cwd(auxiliaryWorktreeDir).quiet();
	} finally {
		await $`git worktree remove --force ${auxiliaryWorktreeDir}`.cwd(testDir).quiet().nothrow();
		await safeCleanup(auxiliaryWorktreeDir);
		auxiliaryWorktreeDir = null;
	}
}

describe("DevKitServer statistics endpoint", () => {
	beforeEach(async () => {
		testDir = createUniqueTestDir("server-statistics");
		filesystem = new FileSystem(testDir);
		await filesystem.ensureDevKitStructure();
		await filesystem.saveConfig({
			projectName: "Server Statistics",
			statuses: ["To Do", "In Progress", "Done"],
			labels: [],
			priorities: ["Urgent", "Low"],
			dateFormat: "YYYY-MM-DD",
			remoteOperations: false,
			checkActiveBranches: false,
		});

		await filesystem.saveTask(createTask({ priority: "Urgent" }));
		await filesystem.saveTask(createTask({ id: "TASK-2", title: "Archived task", status: "Done", priority: "Low" }));
		expect(await archiveTaskFile(filesystem, "TASK-2")).toBe(true);
		await filesystem.saveDraft(createTask({ id: "DRAFT-1", title: "Draft task", status: "Draft" }));

		await startStatisticsServer();
	});

	afterEach(async () => {
		await server?.stop();
		server = null;
		if (auxiliaryWorktreeDir) {
			await $`git worktree remove --force ${auxiliaryWorktreeDir}`.cwd(testDir).quiet().nothrow();
			await safeCleanup(auxiliaryWorktreeDir);
			auxiliaryWorktreeDir = null;
		}
		await safeCleanup(testDir);
	});

	it("reuses branch state while reconciling cached working-copy tasks across statistics requests", async () => {
		if (!server) throw new Error("Server not started");
		const core = standaloneProjectOf(server).core;
		const originalListTasks = core.fs.listTasks.bind(core.fs);
		const originalListArchivedTasks = core.fs.listArchivedTasks.bind(core.fs);
		const originalStatisticsLoader = core.loadAllTasksForStatistics;
		let activeCorpusLoads = 0;
		let archivedCorpusLoads = 0;
		let legacyStatisticsLoads = 0;

		core.fs.listTasks = async (...args) => {
			activeCorpusLoads += 1;
			return await originalListTasks(...args);
		};
		core.fs.listArchivedTasks = async (...args) => {
			archivedCorpusLoads += 1;
			return await originalListArchivedTasks(...args);
		};
		core.loadAllTasksForStatistics = async (progressCallback) => {
			legacyStatisticsLoads += 1;
			return await originalStatisticsLoader.call(core, progressCallback);
		};

		try {
			const first = await requestStatistics();
			expect(first).toMatchObject({
				summary: { totalTasks: 2, completedTasks: 1, completionPercentage: 50, draftCount: 1 },
				distributions: {
					statusCounts: { "To Do": 1, "In Progress": 0, Done: 1 },
					priorityCounts: { urgent: 1, low: 1 },
				},
			});

			const second = await requestStatistics();
			expect(second.summary).toMatchObject({ totalTasks: 2, completedTasks: 1, draftCount: 1 });
		} finally {
			core.fs.listTasks = originalListTasks;
			core.fs.listArchivedTasks = originalListArchivedTasks;
			core.loadAllTasksForStatistics = originalStatisticsLoader;
		}

		// The second warm request performs one exact-content working-copy reconciliation.
		// Branch state remains in the initialized ContentStore and the legacy global loader is unused.
		expect(activeCorpusLoads).toBe(2);
		expect(archivedCorpusLoads).toBe(2);
		expect(legacyStatisticsLoads).toBe(0);
	});

	it("keeps board work blocked by an unfinished archived dependency without counting that dependency", async () => {
		await filesystem.saveTask(createTask({ id: "TASK-3", title: "Set aside", priority: "Urgent" }));
		expect(await archiveTaskFile(filesystem, "TASK-3")).toBe(true);
		const active = await filesystem.loadTask("TASK-1");
		if (!active) throw new Error("Expected active task");
		await filesystem.saveTask({ ...active, dependencies: ["TASK-3"] });

		const stats = await requestStatistics();
		expect(stats).toMatchObject({
			summary: { totalTasks: 2, completedTasks: 1, completionPercentage: 50 },
			distributions: {
				statusCounts: { "To Do": 1, "In Progress": 0, Done: 1 },
				priorityCounts: { urgent: 1, low: 1 },
			},
			bottlenecks: {
				blockedTasks: { items: [expect.objectContaining({ id: "TASK-1", blockingDependencies: ["TASK-3"] })] },
			},
		});

		const statsCli = await $`bun ${getTestCliPath()} statistics --plain`.cwd(testDir).quiet().nothrow();
		expect(statsCli.exitCode).toBe(0);
		const output = statsCli.stdout.toString();
		expect(output).toContain("Total Tasks: 2 (1 open · 1 completed · 50%)");
		expect(output).toContain("Blocked Tasks (1 total):");
		expect(output).toContain("TASK-1 - Statistics task (waiting on TASK-3)");
	});

	it("uses fresh priorities without rebuilding the task corpus", async () => {
		if (!server) throw new Error("Server not started");
		await requestStatistics();
		const serverInternals = standaloneProjectOf(server) as unknown as {
			core: Core;
			getContentStoreInstance: () => Promise<ContentStore>;
		};
		const core = serverInternals.core;
		const store = await serverInternals.getContentStoreInstance();
		const config = await core.fs.loadConfig();
		if (!config) throw new Error("Expected statistics test config");
		const originalEnsureConfigWatcher = store.ensureConfigWatcher.bind(store);
		const originalRefreshTasksForTaskRead = core.refreshTasksForTaskRead.bind(core);
		(store as unknown as { stopConfigWatcher: () => void }).stopConfigWatcher();
		store.ensureConfigWatcher = async () => {};
		core.refreshTasksForTaskRead = async () => false;

		try {
			await core.fs.saveConfig({
				...config,
				priorities: ["Critical", "Urgent", "Low"],
			});

			const refreshed = await requestStatistics();
			expect(refreshed.distributions.statusCounts).toEqual({ "To Do": 1, "In Progress": 0, Done: 1 });
			expect(refreshed.distributions.priorityCounts).toMatchObject({ critical: 0, urgent: 1, low: 1 });
			expect(store.getTaskCorpusSnapshot().config?.priorities).toEqual(["Urgent", "Low"]);
		} finally {
			store.ensureConfigWatcher = originalEnsureConfigWatcher;
			core.refreshTasksForTaskRead = originalRefreshTasksForTaskRead;
		}
	});

	it("reconciles a selected devkit root before reading its statistics", async () => {
		if (!server) throw new Error("Server not started");
		await requestStatistics();

		const rootB = new FileSystem(testDir);
		rootB.setDevKitDirectory("root-b");
		await rootB.ensureDevKitStructure();
		await rootB.saveTask(createTask({ id: "TASK-10", title: "Root B queued", status: "Queued" }));
		await rootB.saveTask(createTask({ id: "TASK-11", title: "Root B queued too", status: "Queued" }));
		await rootB.saveTask(createTask({ id: "TASK-12", title: "Root B done", status: "Done" }));
		expect(await archiveTaskFile(rootB, "TASK-12")).toBe(true);
		await rootB.saveDraft(createTask({ id: "DRAFT-10", title: "Root B draft", status: "Draft" }));
		await rootB.saveDraft(createTask({ id: "DRAFT-11", title: "Root B draft too", status: "Draft" }));

		const core = standaloneProjectOf(server).core;
		await Bun.write(join(testDir, "devkit.config.yml"), rootConfig("Root B", "root-b"));
		core.fs.invalidateConfigCache();
		expect(core.fs.devkitDirName).toBe("root-b");

		const first = await requestStatistics();
		expect(first).toMatchObject({
			summary: { totalTasks: 3, completedTasks: 1, completionPercentage: 33, draftCount: 2 },
			distributions: {
				statusCounts: { Queued: 2, Done: 1 },
			},
		});
		expect(first.distributions.statusCounts).toEqual({ Queued: 2, Done: 1 });

		const second = await requestStatistics();
		expect(second.distributions.statusCounts).toEqual({ Queued: 2, Done: 1 });
	});

	it("refreshes statistics after an active branch ref moves", async () => {
		await restartWithStatisticsBranch(
			createTask({ id: "TASK-10", title: "Branch statistics task", status: "In Progress", priority: "Urgent" }),
		);
		const initial = await requestStatistics();
		expect(initial).toMatchObject({
			summary: { totalTasks: 3 },
			distributions: { statusCounts: { "In Progress": 1 } },
		});

		await addStatisticsBranchTask(
			createTask({ id: "TASK-11", title: "Moved branch statistics task", status: "In Progress", priority: "Low" }),
		);

		const refreshed = await requestStatistics();
		expect(refreshed).toMatchObject({
			summary: { totalTasks: 4 },
			distributions: { statusCounts: { "In Progress": 2 } },
		});
	});

	it("keeps task and config generations coherent during a same-root config change", async () => {
		if (!server) throw new Error("Server not started");
		await requestStatistics();
		const serverInternals = standaloneProjectOf(server) as unknown as {
			core: Core;
			getContentStoreInstance: () => Promise<ContentStore>;
		};
		const store = await serverInternals.getContentStoreInstance();
		const oldConfig = await serverInternals.core.fs.loadConfig();
		if (!oldConfig) throw new Error("Expected statistics test config");
		const originalRefreshTasksForTaskRead = serverInternals.core.refreshTasksForTaskRead.bind(serverInternals.core);
		let releaseRefresh: () => void = () => {};
		let markRefreshStarted: () => void = () => {};
		const refreshStarted = new Promise<void>((resolve) => {
			markRefreshStarted = resolve;
		});
		const refreshGate = new Promise<void>((resolve) => {
			releaseRefresh = resolve;
		});
		serverInternals.core.refreshTasksForTaskRead = async () => {
			markRefreshStarted();
			await refreshGate;
			return false;
		};

		try {
			const pendingStatistics = requestStatistics();
			await refreshStarted;
			(store as unknown as { stopConfigWatcher: () => void }).stopConfigWatcher();
			await serverInternals.core.fs.saveConfig({
				...oldConfig,
				statuses: ["Queued", "Done"],
				priorities: ["Critical"],
			});
			releaseRefresh();

			const inFlight = await pendingStatistics;
			expect(inFlight.distributions.statusCounts).toMatchObject({ "To Do": 1, "In Progress": 0, Done: 1 });
			expect(inFlight.distributions.statusCounts).not.toHaveProperty("Queued");
			expect(inFlight.distributions.priorityCounts).not.toHaveProperty("critical");
		} finally {
			releaseRefresh();
			serverInternals.core.refreshTasksForTaskRead = originalRefreshTasksForTaskRead;
		}

		const refreshed = await requestStatistics();
		expect(refreshed.distributions.statusCounts).toMatchObject({ Queued: 0, "To Do": 1, Done: 1 });
		expect(refreshed.distributions.statusCounts).not.toHaveProperty("In Progress");
		expect(refreshed.distributions.priorityCounts).toMatchObject({ critical: 0, urgent: 1, low: 1 });
	});
});
