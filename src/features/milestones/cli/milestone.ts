import type { Command } from "commander";
import { addHelpSchema } from "../../../app/cli/help-schema.ts";
import { createMultiValueAccumulator, resolveListOutput } from "../../../app/cli/options.ts";
import { openSelectedRecords, requireProjectRoot, requireRuntimeCwd } from "../../../app/cli/project.ts";
import { findDevKitContext } from "../../../infrastructure/storage/find-devkit-root.ts";
import { parseDelimitedStringList } from "../../../shared/list-values.ts";
import { addListWindowOptions, type ListWindowOptions } from "../../../shared/list-window.ts";
import { registerMilestonePlan } from "../../planning/cli/planning.ts";
import { validateListValues } from "../../tasks/cli/edit-options.ts";
import { commandWorkspaceRead } from "../../workspaces/cli/subproject-read.ts";
import { MilestoneHandlers, type MilestoneRemoveArgs } from "../services/milestones.ts";
import { runMilestoneList } from "./milestone-list.ts";
export function registerMilestoneCommands(program: Command) {
	async function runMilestoneMutation(
		action: (handlers: MilestoneHandlers) => Promise<{ message: string }>,
	): Promise<void> {
		const handlers = new MilestoneHandlers(await openSelectedRecords());

		try {
			const result = await action(handlers);
			if (result.message) {
				console.log(result.message);
			}
		} catch (error) {
			console.error(error instanceof Error ? error.message : String(error));
			process.exitCode = 1;
		}
	}

	function parseMilestoneTaskHandling(value: string | undefined): MilestoneRemoveArgs["taskHandling"] | null {
		if (value === undefined) {
			return "clear";
		}
		const normalized = value.trim().toLowerCase();
		if (normalized === "clear" || normalized === "keep" || normalized === "reassign") {
			return normalized;
		}
		return null;
	}

	const milestoneCmd = program
		.command("milestone")
		.aliases(["milestones"])
		.description("group tasks into milestones and track progress");

	registerMilestonePlan(milestoneCmd);
	const milestoneListCommand = addHelpSchema(milestoneCmd.command("list"), {
		examples: [
			"devkit milestone list",
			"devkit milestone list --json",
			"devkit milestone list --show-completed --max-count 10",
			"devkit milestone list --archived",
		],
	})
		.description("list milestones with completion status")
		.option("--show-completed", "include completed milestones")
		.option("--archived", "list archived milestones instead of active ones");
	addListWindowOptions(milestoneListCommand)
		.option("--plain", "print plain text output (default)")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options: ListWindowOptions & { showCompleted?: boolean; archived?: boolean; plain?: boolean }) => {
			const listOutput = await resolveListOutput(options, milestoneListCommand, { alwaysText: true });
			if (!listOutput) return;
			const context = await findDevKitContext(await requireRuntimeCwd());
			const isWorkspace = context?.kind === "workspace";
			const root = isWorkspace ? context.root : await requireProjectRoot();
			const scope = { workspace: commandWorkspaceRead(root), ownRecordsOnly: !isWorkspace };
			await runMilestoneList(scope, options, listOutput);
		});

	addHelpSchema(milestoneCmd.command("add <name>"), {
		arguments: [{ name: "name", description: "Milestone title" }],
		markdownFlag: "description",
		examples: [
			'devkit milestone add "Release 1.0"',
			'devkit milestone add "Beta" --description "Beta scope"',
			'devkit milestone add "Release 1.0" --link web,api',
		],
	})
		.description("add a milestone file")
		.option("--roadmap <id>", "associate a roadmap in this owner")
		.option("--outcome <text>", "measurable outcome")
		.option("--release-goal <text>", "optional release goal")
		.option("-d, --description <text>", "milestone description")
		.option("--due-date <date>", "set due date (YYYY-MM-DD)")
		.option(
			"--link <projects>",
			"in a workspace, link the milestone with the same title in these projects, or create it there (comma-separated or repeated)",
			createMultiValueAccumulator(),
		)
		.action(
			async (
				name: string,
				options: {
					description?: string;
					dueDate?: string;
					link?: string[];
					roadmap?: string;
					outcome?: string;
					releaseGoal?: string;
				},
			) => {
				const blankLink = validateListValues(options.link, "--link", "linked projects");
				if (blankLink) {
					console.error(blankLink);
					process.exitCode = 1;
					return;
				}
				const linkProjects = parseDelimitedStringList(options.link);
				const { description, dueDate } = options;
				await runMilestoneMutation((handlers) =>
					handlers.addMilestone({
						name,
						description,
						dueDate,
						linkProjects,
						roadmap: options.roadmap,
						outcome: options.outcome,
						releaseGoal: options.releaseGoal,
					}),
				);
			},
		);

	const LINK_ARGUMENTS = [
		{ name: "milestone", description: "Active milestone ID or title in the workspace" },
		{ name: "projects", description: "Projects of the workspace, named as for --project" },
	];

	addHelpSchema(milestoneCmd.command("link <milestone> <projects...>"), {
		arguments: LINK_ARGUMENTS,
		notes: [
			"Links the active milestone with the same title in each project, or creates it with the same title and due date.",
			"The progress of the workspace milestone then includes the tasks of the linked milestones. Tasks keep using the milestone of their own project.",
		],
		examples: ['devkit milestone link "Release 1.0" web api'],
	})
		.description("add projects to a workspace milestone")
		.action(async (name: string, projects: string[]) => {
			await runMilestoneMutation((handlers) => handlers.linkMilestone({ name, projects }));
		});

	addHelpSchema(milestoneCmd.command("unlink <milestone> <projects...>"), {
		arguments: LINK_ARGUMENTS,
		notes: [
			"Each project keeps its milestone and its tasks.",
			"To unlink a project that left the workspace, use the name that 'devkit milestone list' shows in the folder of the workspace that has the milestone.",
		],
		examples: ['devkit milestone unlink "Release 1.0" api'],
	})
		.description("remove projects from a workspace milestone")
		.action(async (name: string, projects: string[]) => {
			await runMilestoneMutation((handlers) => handlers.unlinkMilestone({ name, projects }));
		});

	addHelpSchema(milestoneCmd.command("rename <from> <to>"), {
		arguments: [
			{ name: "from", description: "Existing active milestone ID or title" },
			{ name: "to", description: "New milestone title" },
		],
		examples: [
			'devkit milestone rename "Release 1.0" "Release 2.0"',
			'devkit milestone rename m-1 "Release 2.0" --no-update-tasks',
		],
		notes: [
			"A workspace milestone also changes its linked milestones that still have the old title or the old due date. Its output lists each of them.",
		],
	})
		.description("rename a milestone file and update local tasks by default")
		.option("--no-update-tasks", "do not update local tasks that reference the milestone")
		.option("--due-date <date>", "set due date (YYYY-MM-DD)")
		.option("--clear-due-date", "clear milestone due date")
		.action(
			async (
				from: string,
				to: string,
				options: { updateTasks?: boolean; dueDate?: string; clearDueDate?: boolean },
			) => {
				if (options.dueDate !== undefined && options.clearDueDate) {
					console.error("Cannot use --due-date and --clear-due-date together.");
					process.exitCode = 1;
					return;
				}
				await runMilestoneMutation((handlers) =>
					handlers.renameMilestone({
						from,
						to,
						updateTasks: options.updateTasks !== false,
						dueDate: options.clearDueDate ? null : options.dueDate,
					}),
				);
			},
		);

	// Shared by remove and archive, which move the milestone file the same way.
	const MILESTONE_ARCHIVE_NOTE =
		"Moves the milestone file to the archive. 'devkit milestone restore' brings it back; 'devkit milestone delete' deletes it permanently.";

	addHelpSchema(milestoneCmd.command("remove <name>"), {
		arguments: [{ name: "name", description: "Active milestone ID or title to remove" }],
		notes: [
			MILESTONE_ARCHIVE_NOTE,
			"Changes only tasks on the board. Completed and archived tasks and drafts keep the milestone. Restore does not undo task changes.",
		],
		examples: [
			'devkit milestone remove "Release 1.0"',
			'devkit milestone remove "Release 1.0" --task-handling keep',
			'devkit milestone remove "Release 1.0" --task-handling reassign --reassign-to "Release 2.0"',
		],
	})
		.description("archive a milestone and clear it from board tasks by default")
		.option("--task-handling <mode>", "how to handle matching tasks: clear, keep, or reassign", "clear")
		.option("--reassign-to <milestone>", "target active milestone when --task-handling reassign")
		.action(async (name: string, options: { taskHandling?: string; reassignTo?: string }) => {
			const taskHandling = parseMilestoneTaskHandling(options.taskHandling);
			if (!taskHandling) {
				console.error(`Invalid task handling: ${options.taskHandling}. Valid values are: clear, keep, reassign`);
				process.exitCode = 1;
				return;
			}

			await runMilestoneMutation((handlers) =>
				handlers.removeMilestone({
					name,
					taskHandling,
					reassignTo: options.reassignTo,
				}),
			);
		});

	addHelpSchema(milestoneCmd.command("archive <name>"), {
		arguments: [{ name: "name", description: "Active milestone ID or title to archive" }],
		notes: [MILESTONE_ARCHIVE_NOTE],
		examples: ["devkit milestone archive m-1"],
	})
		.description("archive a milestone; its tasks keep it")
		.action(async (name: string) => {
			await runMilestoneMutation((handlers) => handlers.archiveMilestone({ name }));
		});

	addHelpSchema(milestoneCmd.command("restore <name>"), {
		arguments: [{ name: "name", description: "Archived milestone ID or title to restore" }],
		examples: ["devkit milestone restore m-1", 'devkit milestone restore "Release 1.0"'],
	})
		.description("restore an archived milestone by id or title")
		.action(async (name: string) => {
			await runMilestoneMutation((handlers) => handlers.restoreMilestone({ name }));
		});

	addHelpSchema(milestoneCmd.command("delete <name>"), {
		arguments: [{ name: "name", description: "Archived milestone ID or title to delete permanently" }],
		notes: [
			"Works only on an archived milestone. Deletes its file without a prompt; it cannot be restored.",
			"Removes the milestone from the tasks and drafts that name it, by ID or title (printing changed records). A task or draft whose ID several files claim, or a draft whose ID does not match its file name, keeps the milestone and is printed as not cleaned.",
		],
		examples: ["devkit milestone delete m-1"],
	})
		.description("permanently delete an archived milestone and remove it from tasks and drafts")
		.action(async (name: string) => {
			await runMilestoneMutation((handlers) => handlers.deleteMilestone({ name }));
		});
}
