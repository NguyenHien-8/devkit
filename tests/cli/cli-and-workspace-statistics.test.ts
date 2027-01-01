import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ownerPath } from "../../shared/external-storage.ts";
import { DevKitServer } from "../../src/app/api/index.ts";
import { Core } from "../../src/app/devkit.ts";
import type { Decision } from "../../src/features/decisions/types/decisions.ts";
import { runStatisticsCommand } from "../../src/features/statistics/cli/statistics.ts";
import {
	type FormatStatisticsPlainTextOptions,
	formatStatisticsPlainText,
} from "../../src/features/statistics/cli/statistics-plain-text.ts";
import { computeProjectStatistics, type StatisticsSnapshot } from "../../src/features/statistics/domain/statistics.ts";
import { loadWorkspaceStatistics } from "../../src/features/statistics/services/statistics-loader.ts";
import type { Task } from "../../src/features/tasks/types/tasks.ts";
import { changeRegistration, createExternal, createGroup } from "../../src/features/workspaces/services/external.ts";
import { readWorkspaceProjects } from "../../src/infrastructure/storage/workspace.ts";
import { safeCleanup } from "../support/test-utils.ts";

const tempRoots: string[] = [];
let activeServers: DevKitServer[] = [];

afterEach(async () => {
	for (const srv of activeServers) {
		await srv.stop();
	}
	activeServers = [];
	await Promise.all(tempRoots.splice(0).map(safeCleanup));
});

async function createTempDir(prefix: string): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), prefix));
	tempRoots.push(dir);
	return dir;
}

async function initLeafProject(
	root: string,
	name: string,
	prefix: string,
	statuses: string[] = ["To Do", "In Progress", "Done"],
): Promise<Core> {
	await mkdir(join(root, "devkit", "tasks"), { recursive: true });
	await mkdir(join(root, "devkit", "drafts"), { recursive: true });
	await mkdir(join(root, "devkit", "docs"), { recursive: true });
	await mkdir(join(root, "devkit", "decisions"), { recursive: true });
	const statusYaml = statuses.map((s) => `  - "${s}"`).join("\n");
	await writeFile(
		join(root, "devkit", "config.yml"),
		`devkit_data_version: v2.2.0\nproject_name: "${name}"\nstatuses:\n${statusYaml}\npriorities:\n  - high\n  - medium\n  - low\ntypes:\n  - feature\n  - bug\nprefixes:\n  task: "${prefix}"\n`,
		"utf8",
	);
	return new Core(root);
}

async function captureStdout(fn: () => Promise<void>): Promise<string> {
	let output = "";
	const origWrite = process.stdout.write.bind(process.stdout);
	const origLog = console.log;
	process.stdout.write = ((chunk: string | Uint8Array) => {
		output += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
		return true;
	}) as typeof process.stdout.write;
	console.log = (...args: unknown[]) => {
		output += `${args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")}\n`;
	};
	try {
		await fn();
	} finally {
		process.stdout.write = origWrite;
		console.log = origLog;
	}
	return output;
}

describe("CLI statistics command and workspace HTTP endpoints", () => {
	it("outputs versioned JSON and plain-text reports for both single projects and 3-level nested workspaces", async () => {
		const root = await createTempDir("devkit-stats-ws-");
		const platformDir = join(root, "platform");
		const apiDir = join(platformDir, "api");
		const workerDir = join(platformDir, "worker");
		const mobileDir = join(root, "mobile");

		await mkdir(join(root, "devkit"), { recursive: true });
		await writeFile(
			join(root, "devkit", "config.yml"),
			`devkit_data_version: v2.2.0\nproject_name: "Acme Cloud"\nprojects:\n  - ./platform\n  - ./mobile\n`,
			"utf8",
		);
		await mkdir(join(platformDir, "devkit"), { recursive: true });
		await writeFile(
			join(platformDir, "devkit", "config.yml"),
			`devkit_data_version: v2.2.0\nproject_name: "Platform Domain"\nprojects:\n  - ./api\n  - ./worker\n`,
			"utf8",
		);

		const apiCore = await initLeafProject(apiDir, "API Gateway", "api");
		const workerCore = await initLeafProject(workerDir, "Worker Engine", "wrk");
		const mobileCore = await initLeafProject(mobileDir, "Mobile App", "mob");

		const createdApiTask = await apiCore.createTaskFromInput({
			title: "Auth token rotation",
			status: "In Progress",
			priority: "high",
			type: "feature",
			assignee: ["@alice"],
			modifiedFiles: ["src/auth/tokens.ts"],
			implementationPlan: "1. Rotate signing keys",
		});
		await apiCore.createTaskFromInput({
			title: "Gateway rate limiter",
			status: "To Do",
			priority: "medium",
			dependencies: [createdApiTask.task.id],
			modifiedFiles: ["src/auth/tokens.ts"],
		});
		await workerCore.createTaskFromInput({
			title: "Batch queue retry",
			status: "Done",
			priority: "low",
			type: "bug",
			finalSummary: "Fixed retry backoff",
		});
		await mobileCore.createTaskFromInput({
			title: "Offline cache sync",
			status: "To Do",
			priority: "high",
			assignee: ["@bob"],
		});

		// 1. Workspace JSON contract
		const wsJsonRaw = await captureStdout(() =>
			runStatisticsCommand({
				kind: "workspace",
				root,
				outputMode: "json",
				windowDays: 14,
			}),
		);
		const wsEnvelope = JSON.parse(wsJsonRaw) as Omit<StatisticsSnapshot, "schemaVersion"> & {
			schemaVersion: number;
			kind: string;
		};
		expect(wsEnvelope.schemaVersion).toBe(3);
		expect(wsEnvelope.kind).toBe("statistics");
		expect(wsEnvelope.scope.kind).toBe("workspace");
		expect(wsEnvelope.scope.projectCount).toBe(3);
		expect(wsEnvelope.trends.windowDays).toBe(14);
		expect(wsEnvelope.summary.totalTasks).toBe(4);
		expect(wsEnvelope.summary.completedTasks).toBe(1);
		expect(wsEnvelope.summary.blockedCount).toBe(1);
		expect(wsEnvelope.summary.staleDevKitCount).toBe(wsEnvelope.bottlenecks.staleDevKitTasks.total);
		expect(wsEnvelope.timings.devkitAge.count).toBeGreaterThan(0);
		expect(wsEnvelope.portfolio?.nodes.some((n) => n.id === "platform" && n.isSuperproject)).toBe(true);

		// 2. Workspace plain-text contract (0 drafts -> Drafts to Triage section omitted)
		const wsPlain = await captureStdout(() =>
			runStatisticsCommand({
				kind: "workspace",
				root,
				outputMode: "plain",
				windowDays: 30,
			}),
		);
		expect(wsPlain).toContain("Acme Cloud");
		expect(wsPlain).toContain("Next (Live Action Queue):");
		expect(wsPlain).toContain("Workspace Portfolio:");
		expect(wsPlain).toContain("API Gateway");
		expect(wsPlain).toContain("Worker Engine");
		expect(wsPlain).toContain("Mobile App");
		expect(wsPlain).not.toContain("Drafts to Triage");

		// 2b. Opt-in --section, --max-count, and --skip narrowing on JSON and plain text
		await apiCore.createTaskFromInput({
			title: "Second dependent on auth",
			status: "To Do",
			dependencies: [createdApiTask.task.id],
		});
		await apiCore.fs.saveDraft({
			id: "DRAFT-1",
			title: "Parked idea",
			status: "Draft",
			assignee: [],
			labels: [],
			dependencies: [],
			createdDate: "2026-12-08",
			rawContent: "",
		});

		const narrowedJsonRaw = await captureStdout(() =>
			runStatisticsCommand({
				kind: "project",
				root: apiDir,
				outputMode: "json",
				sections: ["actions"],
				maxCount: 1,
				skip: 0,
			}),
		);
		const narrowedEnvelope = JSON.parse(narrowedJsonRaw) as Record<string, unknown> & {
			bottlenecks: StatisticsSnapshot["bottlenecks"];
			waiting: StatisticsSnapshot["waiting"];
		};
		expect(narrowedEnvelope.kind).toBe("statistics");
		expect(narrowedEnvelope.summary).toBeUndefined();
		expect(narrowedEnvelope.trends).toBeUndefined();
		expect(narrowedEnvelope.bottlenecks.blockedTasks.total).toBe(2);
		expect(narrowedEnvelope.bottlenecks.blockedTasks.items).toHaveLength(1);
		expect(narrowedEnvelope.waiting.draftCount).toBe(1);
		expect(narrowedEnvelope.waiting.drafts).toHaveLength(1);

		const withDraftPlain = await captureStdout(() =>
			runStatisticsCommand({
				kind: "project",
				root: apiDir,
				outputMode: "plain",
				sections: ["actions"],
				maxCount: 1,
			}),
		);
		expect(withDraftPlain).toContain("Drafts to Triage (1):");
		expect(withDraftPlain).not.toContain("Period Flow & Pace");

		// 3. Single-project JSON contract (unbounded All window)
		const apiJsonRaw = await captureStdout(() =>
			runStatisticsCommand({
				kind: "project",
				root: apiDir,
				outputMode: "json",
				windowDays: null,
			}),
		);
		const apiEnvelope = JSON.parse(apiJsonRaw) as StatisticsSnapshot & { kind: string };
		expect(apiEnvelope.kind).toBe("statistics");
		expect(apiEnvelope.scope.kind).toBe("project");
		expect(apiEnvelope.scope.windowDays).toBeNull();
		expect(apiEnvelope.summary.totalTasks).toBe(3);
		expect(apiEnvelope.bottlenecks.unblockers.total).toBe(1);
		expect(apiEnvelope.bottlenecks.unblockers.items[0]?.id).toBe(createdApiTask.task.id);
		expect(apiEnvelope.trends).toBeDefined();
		expect(apiEnvelope.distributions).toBeDefined();

		// 4. Workspace HTTP server routes (/workspace/api/statistics, /projects/platform/api/statistics, /statistics)
		await apiCore.updateTaskFromInput(createdApiTask.task.id, { description: "Rotate signing keys without downtime." });
		const server = new DevKitServer({
			root,
			file: join(root, "devkit", "config.yml"),
			projects: await readWorkspaceProjects(root),
		});
		activeServers.push(server);
		await server.start(0, false);
		const port = server.getPort();
		expect(port).toBeTruthy();

		const allStatsRes = await fetch(`http://127.0.0.1:${port}/workspace/api/statistics?days=all`);
		expect(allStatsRes.status).toBe(200);
		const allStats = (await allStatsRes.json()) as StatisticsSnapshot;
		expect(allStats.trends.windowDays).toBeNull();

		const rootStatsRes = await fetch(`http://127.0.0.1:${port}/workspace/api/statistics?days=90`);
		expect(rootStatsRes.status).toBe(200);
		const rootStats = (await rootStatsRes.json()) as StatisticsSnapshot;
		expect(rootStats.scope.kind).toBe("workspace");
		expect(rootStats.scope.projectCount).toBe(3);
		expect(rootStats.trends.windowDays).toBe(90);

		const domainStatsRes = await fetch(`http://127.0.0.1:${port}/projects/platform/api/statistics?days=30`);
		expect(domainStatsRes.status).toBe(200);
		const domainStats = (await domainStatsRes.json()) as StatisticsSnapshot;
		expect(domainStats.scope.kind).toBe("workspace");
		expect(domainStats.scope.projectCount).toBe(2);
		expect(domainStats.summary.totalTasks).toBe(4);
		// The fixture tasks were created and one was edited during this run, so both routes list recent activity.
		const recentLists: Record<string, object[]> = {
			workspaceCreated: rootStats.recentRefs.created,
			workspaceUpdated: rootStats.recentRefs.updated,
			platformCreated: domainStats.recentRefs.created,
			platformUpdated: domainStats.recentRefs.updated,
		};
		const namesWhere = (matches: (tasks: object[]) => boolean) =>
			Object.entries(recentLists)
				.filter(([, tasks]) => matches(tasks))
				.map(([name]) => name);
		expect(namesWhere((tasks) => tasks.length === 0)).toEqual([]);
		expect(namesWhere((tasks) => tasks.some((task) => "rawContent" in task))).toEqual([]);

		const spaRes = await fetch(`http://127.0.0.1:${port}/statistics`);
		expect(spaRes.status).toBe(200);
		expect(spaRes.headers.get("content-type")).toContain("text/html");

		const domainSpaRes = await fetch(`http://127.0.0.1:${port}/projects/platform/statistics`);
		expect(domainSpaRes.status).toBe(200);
		expect(domainSpaRes.headers.get("content-type")).toContain("text/html");
	});

	it("shares branch tasks and contested IDs across CLI statistics, search, board export, list and detail", async () => {
		const { $ } = await import("bun");
		const { getTestCliPath } = await import("../support/test-cli.ts");
		const { loadSingleProjectStatistics, readProjectStatisticsInput } = await import(
			"../../src/features/statistics/services/statistics-loader.ts"
		);

		const repoDir = await createTempDir("devkit-cli-branch-scope-");
		await $`git init -b main`.cwd(repoDir).quiet();

		const core = await initLeafProject(repoDir, "Branch Scope Repo", "TASK");
		const seedTask = (id: string, title: string, status: string) =>
			core.createTask(
				{ id, title, status, createdDate: "2026-01-01T09:00:00Z", assignee: [], labels: [], dependencies: [] },
				false,
			);
		await seedTask("TASK-1", "Main branch baseline", "To Do");
		await $`git add .`.cwd(repoDir).quiet();
		await $`git commit -m "init main"`.cwd(repoDir).quiet();

		await $`git checkout -b feature/other`.cwd(repoDir).quiet();
		await seedTask("TASK-2", "Feature branch exclusive token-xyz", "In Progress");
		await $`git add .`.cwd(repoDir).quiet();
		await $`git commit -m "feature task"`.cwd(repoDir).quiet();

		await $`git checkout main`.cwd(repoDir).quiet();

		const cliPath = getTestCliPath();
		const cliStatsRaw = await captureStdout(() =>
			runStatisticsCommand({ kind: "project", root: repoDir, outputMode: "json", windowDays: null }),
		);
		const cliStats = JSON.parse(cliStatsRaw) as StatisticsSnapshot;
		expect(cliStats.summary.totalTasks).toBe(2);

		const [list, detail] = await Promise.all([
			$`bun ${cliPath} task list --json`.cwd(repoDir).quiet(),
			$`bun ${cliPath} task view 2 --plain`.cwd(repoDir).quiet(),
		]);
		expect(JSON.parse(list.stdout.toString()).tasks.map((task: { id: string }) => task.id)).toEqual([
			"TASK-1",
			"TASK-2",
		]);
		expect(detail.stdout.toString()).toContain("Feature branch exclusive");
		const edit = await $`bun ${cliPath} task edit 2 -s Done`.cwd(repoDir).quiet().nothrow();
		expect(edit.exitCode).toBe(1);
		expect(edit.stderr.toString()).toContain("feature/other");
		expect(await core.fs.loadTask("TASK-2")).toBeNull();

		const exportPath = join(repoDir, "Exported-Board.md");
		const [cliSearch, cliExport, tuiStats] = await Promise.all([
			$`bun ${cliPath} search "token-xyz" --plain`.cwd(repoDir).quiet().nothrow(),
			$`bun ${cliPath} board export ${exportPath} --force`.cwd(repoDir).quiet().nothrow(),
			loadSingleProjectStatistics(new Core(repoDir), { includeCrossBranch: true }),
		]);
		expect(cliSearch.exitCode).toBe(0);
		expect(cliSearch.stdout.toString()).toContain("Feature branch exclusive");

		expect(cliExport.exitCode).toBe(0);
		const exportedMd = await Bun.file(exportPath).text();
		expect(exportedMd).toContain("Main branch baseline");
		expect(exportedMd).toContain("Feature branch exclusive");

		// Interactive TUI statistics (includeCrossBranch: true) sees both branches and preserves ambiguousIds
		expect(tuiStats.summary.totalTasks).toBe(2);

		// Create a cross-branch duplicate claim on TASK-1 with different creation timestamp and verify ambiguousIds propagates
		await $`git checkout -b feature/conflict`.cwd(repoDir).quiet();
		await Bun.write(
			join(repoDir, "devkit", "tasks", "task-1 - Conflicting-claim.md"),
			[
				"---",
				"id: TASK-1",
				"title: Conflicting claim",
				"status: Done",
				"created_date: '2026-12-01T09:00:00Z'",
				"---",
				"",
			].join("\n"),
		);
		await $`git add .`.cwd(repoDir).quiet();
		await $`git commit -m "conflicting claim"`.cwd(repoDir).quiet();
		await $`git checkout main`.cwd(repoDir).quiet();

		const crossBranchInput = await readProjectStatisticsInput(new Core(repoDir), { includeCrossBranch: true });
		expect(crossBranchInput.ambiguousIds?.has("TASK-1")).toBe(true);
	});

	it("lists a ready unblocker before a blocked one in the plain report and labels the blocked one as blocked", () => {
		const task = (id: string, title: string, dependencies: string[] = []): Task => ({
			id,
			title,
			status: "To Do",
			assignee: [],
			labels: [],
			dependencies,
			createdDate: "2026-12-01",
		});
		const snapshot = computeProjectStatistics({
			tasks: [
				task("T-1", "Ready root"),
				task("T-2", "Middle step", ["T-1"]),
				task("T-3", "Leaf A", ["T-2"]),
				task("T-4", "Leaf B", ["T-2"]),
			],
		});

		const unblockerLines = formatStatisticsPlainText(snapshot)
			.split("\n")
			.filter((line) => line.includes(" unblocks "));
		expect(unblockerLines).toHaveLength(2);
		expect(unblockerLines[0]).toContain("T-1 - Ready root");
		expect(unblockerLines[0]).toEndWith(" · Ready now)");
		expect(unblockerLines[1]).toContain("T-2 - Middle step");
		expect(unblockerLines[1]).toEndWith(" · Blocked)");
	});

	it("says how many more items follow a shortened list in the plain report", () => {
		const now = new Date();
		const today = now.toISOString().slice(0, 10);
		const proposedDecision = (n: number): Decision => ({
			id: `decision-${n}`,
			title: `Choice ${n}`,
			date: today,
			status: "proposed",
			context: "",
			decision: "",
			consequences: "",
			rawContent: "",
		});
		const assignedTask = (n: number): Task => ({
			id: `T-${n}`,
			title: `Task ${n}`,
			status: "To Do",
			assignee: [`@person-${n}`],
			labels: [],
			dependencies: [],
			createdDate: today,
		});
		const tasks = [1, 2, 3, 4, 5, 6, 7].map(assignedTask);
		tasks[0] = {
			...assignedTask(1),
			questions: [
				{ index: 1, body: "Which format?", createdDate: today, answers: [] },
				{ index: 2, body: "Which folder?", createdDate: today, answers: [] },
			],
		};
		const snapshot = computeProjectStatistics({
			tasks,
			decisions: [1, 2, 3, 4, 5].map(proposedDecision),
			referenceDate: now,
		});
		// The decision rows and the line after them, up to the next heading.
		const decisionList = (options?: FormatStatisticsPlainTextOptions): string[] => {
			const lines = formatStatisticsPlainText(snapshot, options).split("\n");
			const rows = lines.slice(lines.indexOf("  Proposed Decisions: 5") + 1);
			const end = rows.findIndex((line) => !line.startsWith("    "));
			return rows.slice(0, end).map((line) => line.trim());
		};

		expect(decisionList()).toEqual([
			"* decision-1: Choice 1 (0d)",
			"* decision-2: Choice 2 (0d)",
			"* decision-3: Choice 3 (0d)",
			"+2 more",
		]);
		expect(decisionList({ maxCount: 5 })).toHaveLength(5);
		expect(decisionList({ maxCount: 5 }).some((line) => line.endsWith(" more"))).toBe(false);
		expect(decisionList({ skip: 1 })).toEqual([
			"* decision-2: Choice 2 (0d)",
			"* decision-3: Choice 3 (0d)",
			"* decision-4: Choice 4 (0d)",
			"+1 more",
		]);
		expect(decisionList({ skip: 2 })).toHaveLength(3);
		expect(decisionList({ skip: 2 }).some((line) => line.endsWith(" more"))).toBe(false);

		// A question row names its unit, so it does not read like the list's "+N more".
		const report = formatStatisticsPlainText(snapshot);
		expect(report).toContain("? (+1 more question) (0d)");

		// An inline list ends with the same entry: six of the seven assignees are named, and --max-count shows all.
		const assigneeLine = (options?: FormatStatisticsPlainTextOptions) =>
			formatStatisticsPlainText(snapshot, options)
				.split("\n")
				.find((line) => line.startsWith("Assignees: ")) ?? "";
		expect(assigneeLine()).toEndWith(" · +1 more");
		expect(assigneeLine({ maxCount: 7 })).not.toContain(" more");
	});
});

it("retains group records with zero available repositories after disconnect and detach", async () => {
	const base = await createTempDir("devkit-statistics-");
	const source = join(base, "checkout");
	const root = join(base, "data");
	await mkdir(source);
	expect(Bun.spawnSync(["git", "init", "-q"], { cwd: source }).exitCode).toBe(0);
	await createExternal(root, "Team", [{ id: "a", source }]);
	const project = await createGroup(root, "project", "Service", ["a"]);
	await new Core(ownerPath(root, project)).createTaskFromInput({ title: "Shared" }, false);
	expect((await loadWorkspaceStatistics(root)).scope.projectCount).toBe(1);
	await rename(source, join(base, "moved"));
	const offline = await loadWorkspaceStatistics(root);
	expect(offline.scope.projectCount).toBe(0);
	expect(offline.portfolio?.nodes.map((node) => node.repoCount)).toEqual([0, 0]);
	await changeRegistration(root, "a", "detach");
	const detached = await loadWorkspaceStatistics(root, { scopeSelector: project });
	expect(detached.scope).toMatchObject({ kind: "workspace", projectCount: 0 });
	expect(detached.summary.totalTasks).toBe(1);
	expect((await loadWorkspaceStatistics(root)).scope.projectCount).toBe(0);
});
