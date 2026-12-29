import { INSTRUCTION_GUIDES } from "../../features/agent-instructions/guides/cli-instructions/index.ts";
import { renderConfiguredTaskIds } from "../cli/help-schema.ts";

type RootEntryOptions = {
	version: string;
	initialized: boolean;
	workspace?: boolean;
	color?: boolean;
};

const ANSI = {
	reset: "\u001B[0m",
	logo: "\u001B[1;36m",
	title: "\u001B[1m",
	section: "\u001B[1;33m",
} as const;

export const DEVKIT_ASCII_LOGO_LINES = [
	"██████╗  █████╗  █████╗ ██╗  ██╗██╗      █████╗  ██████╗    ███╗   ███╗██████╗ ",
	"██╔══██╗██╔══██╗██╔══██╗██║ ██╔╝██║     ██╔══██╗██╔════╝    ████╗ ████║██╔══██╗",
	"██████╦╝███████║██║  ╚═╝█████═╝ ██║     ██║  ██║██║  ██╗    ██╔████╔██║██║  ██║",
	"██╔══██╗██╔══██║██║  ██╗██╔═██╗ ██║     ██║  ██║██║  ╚██╗   ██║╚██╔╝██║██║  ██║",
	"██████╦╝██║  ██║╚█████╔╝██║ ╚██╗███████╗╚█████╔╝╚██████╔╝██╗██║ ╚═╝ ██║██████╔╝",
	"╚═════╝ ╚═╝  ╚═╝ ╚════╝ ╚═╝  ╚═╝╚══════╝ ╚════╝  ╚═════╝ ╚═╝╚═╝     ╚═╝╚═════╝ ",
] as const;

function commandLine(command: string, description: string): string {
	return `  ${command.padEnd(46)} ${description}`;
}

function colorize(value: string, code: string, enabled: boolean): string {
	return enabled ? `${code}${value}${ANSI.reset}` : value;
}

function sectionTitle(value: string, color: boolean): string {
	return colorize(value, ANSI.section, color);
}

export function formatRootEntry({ version, initialized, workspace, color = false }: RootEntryOptions): string {
	const logoLines = DEVKIT_ASCII_LOGO_LINES.map((line) => colorize(line, ANSI.logo, color));
	const lines: string[] = [...logoLines, "", `${colorize("DevKit", ANSI.title, color)} v${version}`, ""];

	if (workspace) {
		lines.push(sectionTitle("Workspace:", color));
		lines.push(commandLine("devkit", "Open the 9-tab workspace TUI on Overview"));
		lines.push(commandLine("devkit board", "Open the TUI Kanban board with the tasks of all projects"));
		lines.push(commandLine("devkit overview", "Open Workspace Projects Home & Waiting for You"));
		lines.push(commandLine("devkit statistics --plain", "Summarize workspace metrics and portfolio health"));
		lines.push(commandLine("devkit workspace list", "List workspace projects and task counts"));
		lines.push(commandLine("devkit workspace add <path>", "Add a DevKit project to this workspace"));
		lines.push(commandLine("devkit task list", "Browse or stream tasks across all projects"));
		lines.push(commandLine("devkit browser", "Open the workspace and optional architecture map"));
		lines.push("");
	} else if (!initialized) {
		lines.push("This directory is not initialized for DevKit.", "");
		lines.push(sectionTitle("Project setup:", color));
		lines.push(commandLine("devkit init", "Initialize DevKit interactively"));
		lines.push(commandLine('devkit init "My Project" --defaults', "Initialize with default settings"));
		lines.push(commandLine('devkit init "My Project" --defaults --no-git', "Initialize without Git integration"));
		lines.push("");
	} else {
		lines.push(sectionTitle("Common workflow:", color));
		lines.push(commandLine("devkit", "Open the 9-tab TUI on Project Overview"));
		lines.push(commandLine('devkit search "query" --plain', "Search tasks, docs, and decisions"));
		lines.push(commandLine("devkit statistics --plain", "Inspect project flow, velocity, and bottlenecks"));
		lines.push(commandLine("devkit task list --plain", "List tasks"));
		lines.push(commandLine(renderConfiguredTaskIds("devkit task view {{TASK_ID:123}} --plain"), "Read task context"));
		lines.push(commandLine('devkit task create "Title" -d "Description"', "Create a task"));
		lines.push(commandLine("devkit board", "Open the TUI Kanban board"));
		lines.push(commandLine("devkit browser", "Open the Web UI Kanban board and optional architecture map"));
		lines.push("");
	}

	lines.push(sectionTitle("Local instructions:", color));
	lines.push(commandLine("devkit instructions", "Open or print shipped human guides"));
	lines.push(commandLine("devkit instructions authoring", "Authoring reference for tasks, docs, and decisions"));
	lines.push(commandLine("devkit agent-instructions", "Print the AI agent router and guide index"));
	for (const guide of INSTRUCTION_GUIDES) {
		if (guide.key === "overview" || guide.key === "init-required") continue;
		lines.push(commandLine(`devkit agent-instructions ${guide.key}`, guide.description));
	}
	lines.push("");

	lines.push(sectionTitle("Command help:", color));
	lines.push(commandLine("devkit <command> --help", "Show arguments, options, and examples"));
	lines.push("");
	lines.push("Docs: https://devkit");
	lines.push("");

	return `${lines.join("\n")}\n`;
}

export async function printRootEntry(options: RootEntryOptions): Promise<void> {
	const color = options.color ?? (Boolean(process.stdout.isTTY) && !process.env.NO_COLOR);
	process.stdout.write(formatRootEntry({ ...options, color }));
}
