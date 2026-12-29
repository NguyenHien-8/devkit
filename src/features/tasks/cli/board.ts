import { resolve } from "node:path";
import { stdin as input } from "node:process";
import { createInterface } from "node:readline/promises";
import type { Command } from "commander";
import { hasInteractiveTTY } from "../../../app/cli/options.ts";
import { PROJECT_SELECTION_REQUIRED, requireProjectRoot, requireRuntimeCwd } from "../../../app/cli/project.ts";
import { Core, exportKanbanBoardToFile, updateReadmeWithBoard } from "../../../app/index.ts";
import { defaultProjectName } from "../../../app/init.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { createLoadingScreen } from "../../../shared/tui/loading.ts";
import { collectArchivedMilestoneKeys, milestoneKey } from "../../milestones/services/milestones.ts";
import type { Milestone } from "../../milestones/types/milestones.ts";
import type { Task } from "../types/tasks.ts";
import { printTaskIntegrityWarnings } from "./task.ts";
export function registerBoardCommands(program: Command, version: string) {
	const boardCmd = program.command("board");

	function addBoardOptions(cmd: Command) {
		return cmd
			.addHelpText(
				"after",
				"\nIn a workspace, the board shows the tasks of all projects. It is read-only: press Enter to open a task in its project.\nUse --project <key> to open a project's own board.\nPress Tab to switch tabs or G to turn milestone lanes on or off. In task details, press Ctrl+G for linked architecture.",
			)
			.option("-l, --layout <layout>", "board layout (horizontal|vertical)", "horizontal")
			.option("--vertical", "use vertical layout (shortcut for --layout vertical)")
			.option("-m, --milestones", "group the tasks by milestone");
	}

	async function handleBoardView(options: { layout?: string; vertical?: boolean; milestones?: boolean }) {
		const initialContext = await findDevKitContext(await requireRuntimeCwd());
		if (initialContext?.kind === "workspace") {
			if (!process.stdout.isTTY || !process.stdin.isTTY) {
				throw new Error(PROJECT_SELECTION_REQUIRED);
			}
			const { runSuperprojectBoardTui } = await import("../../workspaces/tui/superproject-session.ts");
			await runSuperprojectBoardTui(initialContext.root, options);
			return;
		}
		if (
			process.env.DEVKIT_SUPERPROJECT_ROOT &&
			process.env.DEVKIT_ACTIVE_SUBPROJECT &&
			process.env.DEVKIT_ACTIVE_SUBPROJECT !== "."
		) {
			if (!process.stdout.isTTY || !process.stdin.isTTY) {
				throw new Error("Board view requires an interactive terminal.");
			}
			const { openSubprojectUnifiedSession } = await import("../../workspaces/tui/superproject-session.ts");
			await openSubprojectUnifiedSession(
				process.env.DEVKIT_SUPERPROJECT_ROOT,
				process.env.DEVKIT_ACTIVE_SUBPROJECT,
				"kanban",
				undefined,
				options.milestones,
			);
			return;
		}
		const cwd = await requireProjectRoot();
		const core = new Core(cwd);
		const config = await core.filesystem.loadConfig();

		const statuses = config?.statuses || [];

		// Use unified view for Tab switching support
		const { runUnifiedView } = await import("../../../app/tui/unified-view.ts");
		await runUnifiedView({
			core,
			initialView: "kanban",
			milestoneMode: options.milestones,
			tasksLoader: async (updateProgress) => {
				const [tasks, milestoneEntities, archivedMilestones] = await Promise.all([
					core.getContentStore(updateProgress).then((store) => store.getTasks()),
					core.filesystem.listMilestones(),
					core.filesystem.listArchivedMilestones(),
				]);
				const resolveMilestoneAlias = (value?: string): string => {
					const normalized = (value ?? "").trim();
					if (!normalized) {
						return "";
					}
					const key = normalized.toLowerCase();
					const looksLikeMilestoneId = /^\d+$/.test(normalized) || /^m-\d+$/i.test(normalized);
					const canonicalInputId = looksLikeMilestoneId
						? `m-${String(Number.parseInt(normalized.replace(/^m-/i, ""), 10))}`
						: null;
					const aliasKeys = new Set<string>([key]);
					if (/^\d+$/.test(normalized)) {
						const numericAlias = String(Number.parseInt(normalized, 10));
						aliasKeys.add(numericAlias);
						aliasKeys.add(`m-${numericAlias}`);
					} else {
						const idMatch = normalized.match(/^m-(\d+)$/i);
						if (idMatch?.[1]) {
							const numericAlias = String(Number.parseInt(idMatch[1], 10));
							aliasKeys.add(numericAlias);
							aliasKeys.add(`m-${numericAlias}`);
						}
					}
					const idMatchesAlias = (milestoneId: string): boolean => {
						const idKey = milestoneId.trim().toLowerCase();
						if (aliasKeys.has(idKey)) {
							return true;
						}
						const idMatch = milestoneId.trim().match(/^m-(\d+)$/i);
						if (!idMatch?.[1]) {
							return false;
						}
						const numericAlias = String(Number.parseInt(idMatch[1], 10));
						return aliasKeys.has(numericAlias) || aliasKeys.has(`m-${numericAlias}`);
					};
					const findIdMatch = (milestones: Milestone[]): Milestone | undefined => {
						const rawExactMatch = milestones.find((milestone) => milestone.id.trim().toLowerCase() === key);
						if (rawExactMatch) {
							return rawExactMatch;
						}
						if (canonicalInputId) {
							const canonicalRawMatch = milestones.find(
								(milestone) => milestone.id.trim().toLowerCase() === canonicalInputId,
							);
							if (canonicalRawMatch) {
								return canonicalRawMatch;
							}
						}
						return milestones.find((milestone) => idMatchesAlias(milestone.id));
					};

					const activeIdMatch = findIdMatch(milestoneEntities);
					if (activeIdMatch) {
						return activeIdMatch.id;
					}
					if (looksLikeMilestoneId) {
						const archivedIdMatch = findIdMatch(archivedMilestones);
						if (archivedIdMatch) {
							return archivedIdMatch.id;
						}
					}
					const activeTitleMatches = milestoneEntities.filter(
						(milestone) => milestone.title.trim().toLowerCase() === key,
					);
					if (activeTitleMatches.length === 1) {
						return activeTitleMatches[0]?.id ?? normalized;
					}
					if (activeTitleMatches.length > 1) {
						return normalized;
					}
					const archivedIdMatch = findIdMatch(archivedMilestones);
					if (archivedIdMatch) {
						return archivedIdMatch.id;
					}
					const archivedTitleMatches = archivedMilestones.filter(
						(milestone) => milestone.title.trim().toLowerCase() === key,
					);
					if (archivedTitleMatches.length === 1) {
						return archivedTitleMatches[0]?.id ?? normalized;
					}
					return normalized;
				};
				const archivedKeys = new Set(collectArchivedMilestoneKeys(archivedMilestones, milestoneEntities));
				const normalizedTasks =
					archivedKeys.size > 0
						? tasks.map((task) => {
								const key = milestoneKey(resolveMilestoneAlias(task.milestone));
								if (!key || !archivedKeys.has(key)) {
									return task;
								}
								return { ...task, milestone: undefined };
							})
						: tasks;
				return {
					tasks: normalizedTasks.map((t) => ({ ...t, status: t.status || "" })),
					statuses,
				};
			},
		});
	}

	addBoardOptions(boardCmd).description("display tasks in a Kanban board").action(handleBoardView);

	addBoardOptions(boardCmd.command("view").description("display tasks in a Kanban board")).action(handleBoardView);

	async function confirmBoardExportOverwrite(outputPath: string): Promise<boolean> {
		if (!hasInteractiveTTY) {
			console.error(`File "${outputPath}" already exists. Pass --force to overwrite.`);
			process.exitCode = 1;
			return false;
		}
		const rl = createInterface({ input });
		try {
			const answer = await rl.question(`File "${outputPath}" already exists. Overwrite? (y/N): `);
			if (!answer.toLowerCase().startsWith("y")) {
				console.log("Export cancelled.");
				return false;
			}
			return true;
		} finally {
			rl.close();
		}
	}

	boardCmd
		.command("export [filename]")
		.description("export kanban board to markdown file")
		.option("--force", "overwrite existing file without confirmation")
		.option("--readme", "export to README.md with markers")
		.option("--export-version <version>", "version to include in the export")
		.action(async (filename, options) => {
			const cwd = await requireProjectRoot();
			const core = new Core(cwd);
			const config = await core.filesystem.loadConfig();
			const statuses = config?.statuses || [];
			if (await printTaskIntegrityWarnings(core)) return;

			// Load tasks with progress tracking
			const loadingScreen = await createLoadingScreen("Loading tasks for export");

			let finalTasks: Task[];
			try {
				finalTasks = await core.queryTasks({ refreshCrossBranch: false });

				loadingScreen?.update(`Total tasks: ${finalTasks.length}`);

				// Close loading screen before export
				loadingScreen?.close();

				// Get project name from config or use directory name
				const projectName = defaultProjectName(cwd, config);

				if (options.readme) {
					const exportVersion = options.exportVersion || version;
					await updateReadmeWithBoard(finalTasks, statuses, projectName, exportVersion);
					console.log("Updated README.md with Kanban board.");
					return;
				}

				const outputFile = filename || "DevKit";
				const outputPath = resolve(cwd, outputFile as string);
				const fileExists = await Bun.file(outputPath).exists();
				if (fileExists && !options.force && !(await confirmBoardExportOverwrite(outputPath))) {
					return;
				}

				await exportKanbanBoardToFile(finalTasks, statuses, outputPath, projectName, options.force || !fileExists);
				console.log(`Exported board to ${outputPath}`);
			} catch (error) {
				loadingScreen?.close();
				throw error;
			}
		});
}
