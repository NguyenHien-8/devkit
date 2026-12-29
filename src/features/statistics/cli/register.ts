import type { Command } from "commander";
import { addHelpSchema } from "../../../app/cli/help-schema.ts";
import { createMultiValueAccumulator, getReadOutputMode, reportCommandFailure } from "../../../app/cli/options.ts";
import { requireRuntimeCwd } from "../../../app/cli/project.ts";
import type { ReadOutputOptions } from "../../../app/cli/read-output-mode.ts";
import { reportRefusal } from "../../../app/cli/report-refusal.ts";
import { Core } from "../../../app/index.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { readListWindow } from "../../../shared/list-window.ts";
export function registerStatisticsCommands(program: Command) {
	addHelpSchema(
		program
			.command("statistics")
			.alias("stats")
			.description("query project or workspace statistics as interactive TUI, --plain text, or --json")
			.option("--plain", "print plain text statistics output")
			.option("--json", "print versioned machine-readable JSON output")
			.option("--days <days>", "time window in days (e.g. 14, 30, 90, or 'all'; default: 'all')")
			.option(
				"--section <section>",
				"narrow text or JSON output to summary, actions, flow, or portfolio (repeatable or comma-separated)",
				createMultiValueAccumulator(),
			)
			.option(
				"--max-count <n>",
				"limit ranked task/item lists in plain or JSON output to at most n items (plain text shows a few per list by default; raise n to see more)",
			)
			.option("--skip <n>", "skip the first n items of ranked lists in plain or JSON output"),
		{
			notes: ["In a workspace, use --project <key> for one project or --project . for root tasks."],
			examples: [
				"devkit statistics",
				"devkit statistics --plain",
				"devkit statistics --json",
				"devkit statistics --days 30 --plain",
				"devkit statistics --section actions --max-count 5 --json",
			],
		},
	).action(
		async (
			options: ReadOutputOptions & {
				days?: string;
				section?: string[];
				maxCount?: string;
				skip?: string;
			},
			command: Command,
		) => {
			try {
				const baseOutputMode = getReadOutputMode(options);
				if (!baseOutputMode) return;
				const parsedWindow = await reportRefusal(() =>
					readListWindow(
						{ maxCount: options.maxCount, skip: options.skip, json: options.json },
						command,
						process.argv.slice(2),
					),
				);
				if (!parsedWindow) return;
				const { parseStatisticsSections, parseStatisticsWindowDays, runStatisticsCommand } = await import(
					"./statistics.ts"
				);
				const windowDays = parseStatisticsWindowDays(options.days);
				if (windowDays === "invalid") {
					console.error(`Invalid --days value "${options.days}". Provide a positive integer (1-3650) or "all".`);
					process.exitCode = 1;
					return;
				}
				const sections = parseStatisticsSections(options.section);
				if (sections === "invalid") {
					console.error(
						`Invalid --section value "${(options.section ?? []).join(",")}". Use summary, actions, flow, or portfolio.`,
					);
					process.exitCode = 1;
					return;
				}
				const forcesText = parsedWindow.forcesText || (sections !== null && sections.length > 0);
				const outputMode = baseOutputMode === "interactive" && forcesText ? "plain" : baseOutputMode;

				const context = await findDevKitContext(await requireRuntimeCwd());
				if (!context) {
					console.error("No DevKit project found. Run `devkit init` to initialize.");
					process.exit(1);
				}
				if (context.kind === "project") {
					const config = await new Core(context.root).filesystem.loadConfig();
					if (!config) {
						console.error("No devkit project found. Initialize one first with: devkit init");
						process.exit(1);
					}
				}

				await runStatisticsCommand({
					kind: context.kind,
					root: context.root,
					outputMode,
					windowDays,
					sections,
					maxCount: parsedWindow.maxCount,
					skip: options.skip !== undefined ? parsedWindow.skip : undefined,
				});
			} catch (err) {
				reportCommandFailure("Failed to compute statistics", err);
			}
		},
	);
}
