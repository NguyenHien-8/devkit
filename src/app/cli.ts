#!/usr/bin/env node

import { Command } from "commander";
import { refreshAgentInstructions } from "../features/agent-instructions/agent-instructions.ts";
import { registerInstructionsCommand } from "../features/agent-instructions/cli/instructions.ts";
import { registerArchitectureCommands } from "../features/architecture/cli/architecture.ts";
import { registerDraftCommands } from "../features/drafts/cli/draft.ts";
import { registerBrowserCommands } from "../features/export/cli/browser.ts";
import { registerMilestoneCommands } from "../features/milestones/cli/milestone.ts";
import { registerOverviewCommands } from "../features/overview/cli/overview.ts";
import { registerRecordCommands } from "../features/records/cli/commands.ts";
import { registerDoctorCommands } from "../features/records/cli/doctor.ts";
import { registerSearchCommands } from "../features/search/cli/search.ts";
import { registerConfigCommands } from "../features/settings/cli/config.ts";
import { registerInitCommands } from "../features/settings/cli/init.ts";
import { registerStatisticsCommands } from "../features/statistics/cli/register.ts";
import { registerBoardCommands } from "../features/tasks/cli/board.ts";
import { registerCleanupCommands } from "../features/tasks/cli/cleanup.ts";
import { validateLabelEdit, validateTaskListFlags } from "../features/tasks/cli/edit-options.ts";
import { registerTaskCommands } from "../features/tasks/cli/task.ts";
import { registerWorkspaceCommands, resolveWorkspaceTarget } from "../features/workspaces/cli/workspace.ts";
import { selectWorkspaceProject } from "../features/workspaces/services/workspace.ts";
import { DEVKIT_FORCE_PROJECT_ROOT_ENV, findDevKitContext } from "../infrastructure/storage/find-devkit-root.ts";
import { isConfigValueError } from "../infrastructure/storage/parse-config.ts";
import { lastOpenedRoot, rememberOpenedRoot } from "../infrastructure/system/preferences.ts";
import { DEVKIT_CWD_ENV, resolveRuntimeCwd } from "../infrastructure/system/runtime-cwd.ts";
import { getVersion } from "../infrastructure/system/version.ts";
import { registerCompletionCommand } from "./cli/completion.ts";
import { hasInteractiveTTY, NO_CHANGES_APPLIED, reportCommandFailure } from "./cli/options.ts";
import { PROJECT_SELECTION_REQUIRED, requireRuntimeCwd } from "./cli/project.ts";
import { Core } from "./index.ts";
import { onUiOpen } from "./tui/startup.ts";
import { upgradeV1Project } from "./upgrade-v1.ts";

// Windows color fix
if (process.platform === "win32") {
	const term = process.env.TERM;
	if (!term || /^(xterm|dumb|ansi|vt100)$/i.test(term)) {
		process.env.TERM = "xterm-256color";
	}
}

// When the reader of stdout goes away early, as in `devkit task view TASK-1 --json | head -1`, the next
// stdout write fails with EPIPE. That is normal shell use and nobody is left to read the rest, so every
// command ends quietly here with the status it has already set: 0 unless it reported a failure.
// Other stdout errors, such as a full disk, still crash.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
	if (error.code !== "EPIPE") throw error;
	process.exit();
});

async function confirmPreviousProject(cwd: string) {
	const last = await lastOpenedRoot(cwd);
	if (!last) return;
	const { confirm } = await import("@clack/prompts");
	const open = await confirm({ message: `Open last project or workspace at ${last}?`, initialValue: false });
	if (open === true) return last;
}

/** Upgrade project data before routing commands. Keep standard output available for the command result. */
async function prepareProject(root: string): Promise<void> {
	const upgrade = await upgradeV1Project(root);
	if (upgrade?.records) {
		const count = `${upgrade.records} ${upgrade.records === 1 ? "record" : "records"}`;
		console.error(`Upgraded DevKit data in ${root}: ${count}${upgrade.changedConfig ? " and config" : ""}.`);
	}
	if (upgrade?.pending) console.warn(upgrade.pending);
	if (upgrade?.unmarkedNotice) console.warn(upgrade.unmarkedNotice);

	const refresh = () => {
		const updated = refreshAgentInstructions(root).filter(({ action }) => action === "updated");
		if (updated.length)
			console.error(`Updated DevKit instructions in ${updated.map((file) => file.fileName).join(", ")}.`);
	};
	if (upgrade && !upgrade.pending) refresh();
	else onUiOpen(refresh);
}

// Temporarily isolate BUN_OPTIONS during CLI parsing to prevent conflicts
// Save the original value so it's available for subsequent commands
const originalBunOptions = process.env.BUN_OPTIONS;
if (process.env.BUN_OPTIONS) {
	delete process.env.BUN_OPTIONS;
}

const version = await getVersion();

// Bare-run entry handling (before Commander parses commands)
// Show a plain local help entry when invoked without subcommands, unless help/version requested.
try {
	let rawArgs = process.argv.slice(2);
	// Some package managers (e.g., Bun global shims) may inject the resolved
	// CLI executable path as the first non-node argument. Strip it if detected.
	if (rawArgs.length > 0) {
		const first = rawArgs[0];
		if (
			typeof first === "string" &&
			/node_modules[\\/]+devkit-(darwin|linux|windows)-[^\\/]+[\\/]+devkit(\.exe)?$/.test(first)
		) {
			rawArgs = rawArgs.slice(1);
		}
	}
	const wantsHelp = rawArgs.includes("-h") || rawArgs.includes("--help");
	const wantsVersion = rawArgs.includes("-v") || rawArgs.includes("--version");
	const wantsPlain = rawArgs.includes("--plain");
	const isBareRoot = rawArgs.length === 0 || (rawArgs.length === 1 && wantsPlain);
	if (isBareRoot && !wantsHelp && !wantsVersion) {
		let initialized = false;
		let reopened = false;
		let workspace = false;
		let resolvedRoot: string | undefined;
		try {
			const runtimeCwd = await resolveRuntimeCwd();
			let context = await findDevKitContext(runtimeCwd.cwd, prepareProject).catch((error: unknown) => {
				console.error(error instanceof Error ? error.message : String(error));
				process.exit(1);
			});
			if (!context && hasInteractiveTTY && !wantsPlain && !process.env[DEVKIT_CWD_ENV]) {
				const last = await confirmPreviousProject(runtimeCwd.cwd);
				if (last) {
					context = await findDevKitContext(last, prepareProject);
					reopened = true;
				}
			}
			workspace = context?.kind === "workspace";
			resolvedRoot = context?.root;
			if (context?.kind === "project") {
				const core = new Core(context.root);
				const cfg = await core.filesystem.loadConfig();
				initialized = !!cfg;
			}
		} catch (error) {
			// An initialized project whose config DevKit refuses to read must not be presented as an
			// uninitialized directory: report the value and stop, as every other entry point does.
			if (isConfigValueError(error)) {
				console.error(error.message);
				process.exit(1);
			}
			initialized = false;
		}

		if (hasInteractiveTTY && !wantsPlain && resolvedRoot && (workspace || initialized)) {
			try {
				rememberOpenedRoot(resolvedRoot);
				if (workspace) {
					const { runSuperprojectOverviewTui } = await import(
						"../features/workspaces/tui/superproject-overview-tui.ts"
					);
					await runSuperprojectOverviewTui(resolvedRoot);
				} else {
					const { runDevKitTuiShell } = await import("./tui/app-shell.ts");
					await runDevKitTuiShell({
						core: new Core(resolvedRoot),
						initialTab: "overview",
						reopened,
					});
				}
			} catch (tuiError) {
				reportCommandFailure("Failed to display project overview", tuiError);
				process.exit(1);
			}
			process.exit(0);
		}

		const { printRootEntry } = await import("./tui/root-entry.ts");
		await printRootEntry({
			version,
			workspace,
			initialized,
			...(wantsPlain ? { color: false } : {}),
		});
		// Ensure we don't enter Commander command parsing
		process.exit(0);
	}
} catch {
	// Fall through to normal CLI parsing on any root entry error.
}

const program = new Command();
program
	.name("devkit")
	.description("DevKit - Markdown-native task and project management CLI")
	.option("--project <project>", "run this command in the named workspace project (or . for the workspace root)")
	.version(version, "-v, --version", "display version number")
	.showSuggestionAfterError()
	.showHelpAfterError("Run with --help to see arguments, options, and examples.");

// Init targets the current directory. The retired MCP command only prints a removal notice.
function skipsProjectLookup(topLevelCommand: Command): boolean {
	return ["init", "mcp"].includes(topLevelCommand.name());
}

// Commander renders --help before preAction. Resolve the project before dispatch so
// help and the command itself read the same task prefix and workflow configuration.
program.hook("preSubcommand", async (root, top) => {
	if (skipsProjectLookup(top)) return;
	const targetProject: string | undefined = root.opts().project;
	// A move names a child but runs from the workspace that contains it.
	const subcommand = root.args[1];
	const isWorkspaceRecordMove =
		(top.name() === "decision" || top.name() === "doc") && (subcommand === "promote" || subcommand === "demote");
	if (targetProject !== undefined && !isWorkspaceRecordMove) {
		const workspaceRoot = await resolveWorkspaceTarget();
		process.env.DEVKIT_SUPERPROJECT_ROOT = workspaceRoot;
		if (targetProject === ".") {
			process.env[DEVKIT_CWD_ENV] = workspaceRoot;
			if (top.name() !== "workspace") {
				process.env.DEVKIT_ACTIVE_SUBPROJECT = ".";
				process.env[DEVKIT_FORCE_PROJECT_ROOT_ENV] = "1";
			}
		} else {
			const project = await selectWorkspaceProject(workspaceRoot, targetProject);
			process.env.DEVKIT_ACTIVE_SUBPROJECT = project.id;
			process.env[DEVKIT_CWD_ENV] = project.path;
		}
	}
});

/**
 * The commands that run at a workspace root and handle the workspace themselves, such as lists, search and
 * statistics, which read every project in it. With `--project <key>` naming a parent project, one that mounts
 * other projects, they see the parent as a workspace, so their lists include the projects it mounts.
 * Every handler in this group, including any new subcommand of a command listed here, must handle a workspace
 * context itself: calling requireProjectRoot() would answer "Choose a project" even under `--project <parent>`.
 * Every other command works on one project's own records; the preAction hook below gives it that project.
 * For both kinds, `--project .` means the workspace root's own records (set in the preSubcommand hook above).
 */
function handlesWorkspace(top: Command, command: Command, projectSelected: boolean): boolean {
	// The board shows the tasks of all projects at a workspace root, and the selected project's own Kanban board with --project.
	if (top.name() === "board" && command.name() !== "export") return !projectSelected;
	return (
		top.name() === "browser" ||
		[
			"workspace",
			"instructions",
			"agent-instructions",
			"doc",
			"decision",
			"milestone",
			"config",
			"search",
			"completion",
			"overview",
			"statistics",
		].includes(top.name()) ||
		(top.name() === "task" && (["list", "view", "flow"].includes(command.name()) || command === taskCmd)) ||
		(top.name() === "draft" && command.name() === "list")
	);
}

// Reject invalid list edits before the next hook can upgrade a 1.x project and change its files.
program.hook("preAction", (_root, command) => {
	if (command.name() !== "edit") return;
	const record = command.parent?.name();
	let error: string | undefined;
	if (record === "task" || record === "draft") error = validateTaskListFlags(command.opts(), "edit");
	if (record === "doc") error = validateLabelEdit(command.opts());
	if (error) throw new Error(`${error}\n${NO_CHANGES_APPLIED}`);
});

// Gives a command that works on one project's own records exactly one project. With --project it opens the
// selected project alone, even when that project mounts other projects. At a workspace root without --project
// it is refused, because the command cannot guess the project.
program.hook("preAction", async (root, command) => {
	let top = command;
	while (top.parent && top.parent !== program) top = top.parent;
	if (top.name() === "architecture" || skipsProjectLookup(top)) return;
	// Setup is scoped to explicitly chosen roots. Never upgrade or refresh the launch directory.
	if (
		(top.name() === "browser" && (command.opts().setup || command.opts().storageParent)) ||
		(top.name() === "workspace" && ["discover", "external"].includes(command.name()))
	)
		return;
	// Doctor must be able to inspect and repair records that block an upgrade.
	const context = await findDevKitContext(
		await requireRuntimeCwd(),
		top.name() === "doctor" ? undefined : prepareProject,
	);
	const projectSelected = root.opts().project !== undefined;
	if (handlesWorkspace(top, command, projectSelected)) return;
	if (projectSelected) {
		process.env[DEVKIT_FORCE_PROJECT_ROOT_ENV] = "1";
		return;
	}
	if (context?.kind === "workspace") {
		throw new Error(PROJECT_SELECTION_REQUIRED);
	}
});

registerInitCommands(program);
const taskCmd = registerTaskCommands(program);
registerSearchCommands(program);
registerDraftCommands(program);
registerMilestoneCommands(program);
registerBoardCommands(program, version);
registerRecordCommands(program);
registerConfigCommands(program);
registerDoctorCommands(program);
registerCleanupCommands(program);
registerBrowserCommands(program, version);
registerOverviewCommands(program);
registerStatisticsCommands(program);
registerWorkspaceCommands(program);

registerArchitectureCommands(program, version);
// Completion command group
registerCompletionCommand(program);

// Instructions command group
registerInstructionsCommand(program);

// Old MCP clients read stdout as protocol messages. Keep the removal notice on stderr
// and accept their existing arguments without opening or changing the project.
program
	.command("mcp [ignored...]", { hidden: true })
	// 1.x client configurations could name the project folder with `mcp start --cwd <path>`.
	.option("--cwd <path>")
	.allowUnknownOption()
	.helpOption(false)
	.action(() => {
		console.error(
			[
				"The DevKit MCP server is no longer supported. Agents now use the devkit CLI: run devkit agent-instructions.",
				"Remove the DevKit MCP server entry from your agent client.",
			].join("\n"),
		);
		process.exitCode = 1;
	});

program
	.parseAsync(process.argv)
	.catch((error) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	})
	.finally(() => {
		// Restore BUN_OPTIONS after CLI parsing completes so it's available for subsequent commands
		if (originalBunOptions) {
			process.env.BUN_OPTIONS = originalBunOptions;
		}
	});
