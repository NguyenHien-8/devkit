import * as clack from "@clack/prompts";
import type { Command } from "commander";
import { addHelpSchema } from "../../../app/cli/help-schema.ts";
import { hasInteractiveTTY, reportCommandFailure } from "../../../app/cli/options.ts";
import { requireProjectRoot } from "../../../app/cli/project.ts";
import { formatCleanupResult, formatCleanupTaskCount } from "../../../app/devkit.ts";
import { Core } from "../../../app/index.ts";
import { DEFAULT_STATUSES } from "../../../shared/constants/index.ts";
import { getTerminalStatus } from "../../../shared/terminal-status.ts";
import { formatUtcDateForDisplay } from "../../../shared/utc-date-display.ts";
import { CLEANUP_AGE_OPTIONS } from "../domain/cleanup-age.ts";
export function registerCleanupCommands(program: Command) {
	// Cleanup command: move finished tasks to Completed by age
	addHelpSchema(program.command("cleanup"), {
		notes: [
			"Prompts interactively for minimum age and confirmation, so both stdin and stdout must be an interactive TTY.",
			"Moved tasks keep their IDs and links. List them with 'devkit task list --completed'.",
		],
		examples: ["devkit cleanup"],
	})
		.description("move tasks in the final status to Completed, optionally filtered by age")
		.action(async () => {
			// Cleanup asks two questions. Unless its input and its output are both a terminal nobody can
			// answer them, and exiting 0 after moving nothing would read as success.
			if (!hasInteractiveTTY) {
				clack.cancel(
					"Cleanup needs an interactive terminal for both its input and its output, because it asks which tasks to move to Completed. Nothing was moved.",
				);
				process.exitCode = 1;
				return;
			}
			try {
				const cwd = await requireProjectRoot();
				const core = new Core(cwd);

				// Check if devkit project is initialized
				const config = await core.filesystem.loadConfig();
				if (!config) {
					console.error("No devkit project found. Initialize one first with: devkit init");
					process.exit(1);
				}

				const statuses = config.statuses ?? [...DEFAULT_STATUSES];
				const terminalStatus = getTerminalStatus(statuses);
				if (!terminalStatus) {
					console.log("No terminal status configured for cleanup.");
					return;
				}

				const terminalStatusTasks = await core.getTerminalStatusTasksByAge(0);

				if (terminalStatusTasks.length === 0) {
					console.log(`No ${terminalStatus} tasks found to clean up.`);
					return;
				}

				console.log(`Found ${formatCleanupTaskCount(terminalStatusTasks.length)} marked as ${terminalStatus}.`);

				const selectedAgePrompt = await clack.select({
					message: "Minimum age for cleanup",
					options: CLEANUP_AGE_OPTIONS,
				});
				const selectedAge = clack.isCancel(selectedAgePrompt) ? undefined : selectedAgePrompt;

				if (selectedAge === undefined) {
					console.log("Cleanup cancelled.");
					return;
				}

				const tasksToMove = await core.getTerminalStatusTasksByAge(selectedAge);

				if (tasksToMove.length === 0) {
					console.log("No finished tasks match this selection.");
					return;
				}

				console.log(`\nFound ${formatCleanupTaskCount(tasksToMove.length)} to move to Completed:`);
				for (const task of tasksToMove.slice(0, 5)) {
					const date = formatUtcDateForDisplay(task.updatedDate || task.createdDate, {
						dateFormat: config.dateFormat,
					});
					console.log(`  - ${task.id}: ${task.title} (${date})`);
				}
				if (tasksToMove.length > 5) {
					console.log(`  ... and ${tasksToMove.length - 5} more`);
				}

				const confirmedPrompt = await clack.confirm({
					message: `Move ${formatCleanupTaskCount(tasksToMove.length)} to Completed?`,
					initialValue: false,
				});
				const confirmed = clack.isCancel(confirmedPrompt) ? false : confirmedPrompt;

				if (!confirmed) {
					console.log("Cleanup cancelled.");
					return;
				}

				console.log("Moving tasks to Completed...");
				// Only the tasks that were just shown and confirmed, not whatever matches the age by now.
				const result = await core.archiveTerminalStatusTasks(tasksToMove.map((task) => task.id));
				const lines = formatCleanupResult(result, tasksToMove.length);
				for (const line of lines.skipped) console.log(line);
				for (const line of lines.failed) console.error(line);
				console.log(lines.summary);
			} catch (err) {
				reportCommandFailure("Failed to run cleanup", err);
			}
		});
}
