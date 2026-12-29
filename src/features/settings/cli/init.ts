import * as clack from "@clack/prompts";
import type { Command } from "commander";
import { type CompletionInstallResult, installCompletion } from "../../../app/cli/completion.ts";
import { addHelpSchema } from "../../../app/cli/help-schema.ts";
import { hasInteractiveTTY, reportCommandFailure } from "../../../app/cli/options.ts";
import { requireRuntimeCwd } from "../../../app/cli/project.ts";
import { Core, initializeGitRepository, isGitRepository } from "../../../app/index.ts";
import { defaultProjectName, initializeProject } from "../../../app/init.ts";
import { upgradeV1Project } from "../../../app/upgrade-v1.ts";
import { normalizeProjectDevKitDirectory } from "../../../infrastructure/storage/devkit-directory.ts";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES, DEFAULT_INIT_CONFIG } from "../../../shared/constants/index.ts";
import {
	addAgentInstructions,
	formatAgentInstructionResults,
	resolveInitAgentInstructionFiles,
} from "../../agent-instructions/agent-instructions.ts";
import { getTaskPrefixError } from "../domain/prefix-config.ts";
import type { DevKitConfig } from "../types/settings.ts";
import { runAdvancedConfigWizard } from "./advanced-config-wizard.ts";
import { getDefaultAdvancedConfig } from "./config.ts";
export function registerInitCommands(program: Command) {
	addHelpSchema(program.command("init [projectName]"), {
		arguments: [{ name: "projectName", description: "Project name (prompted in interactive terminals when omitted)" }],
		notes: [
			"Offers to install instructions in AGENTS.md and an existing CLAUDE.md. Scripted runs install by default.",
			"Existing outdated DevKit sections are always refreshed, including with --no-agent-instructions.",
		],
		examples: [
			'devkit init "My Project" --defaults',
			'devkit init "My Project" --defaults --no-git',
			'devkit init "My Project" --defaults --task-prefix back',
		],
	})
		.description("initialize a DevKit project in the current directory")
		.optionsGroup("Project setup:")
		.option("--devkit-dir <path>", "devkit folder: devkit, .devkit, or a custom project-relative path")
		.option("--config-location <location>", "where to store config.yml: folder or root")
		.option(
			"--task-prefix <prefix>",
			"task ID prefix, letters only (default: task; draft, doc, and decision are reserved)",
		)
		.option("--no-git", "initialize without Git integration")
		.option("--no-agent-instructions", "skip installing new DevKit instruction sections")
		.option("--defaults", "use default values for all prompts")
		.optionsGroup("Advanced settings:")
		.option(
			"--check-branches <boolean>",
			"show tasks, documents and decisions across branches and worktrees (default: true)",
		)
		.option("--include-remote <boolean>", "refresh and include branches from origin (default: true)")
		.option("--branch-days <number>", "maximum branch age in days (default: 0, include all)")
		.option("--bypass-git-hooks <boolean>", "bypass git hooks when committing (default: false)")
		.option("--zero-padded-ids <number>", "zero-pad numeric IDs to N digits (0 to disable)")
		.option("--default-editor <editor>", "default editor command")
		.option("--web-port <number>", "default web UI port (default: 6420)")
		.option("--auto-open-browser <boolean>", "auto-open browser for web UI (default: true)")
		.action(
			async (
				projectName: string | undefined,
				options: {
					checkBranches?: string;
					includeRemote?: string;
					branchDays?: string;
					bypassGitHooks?: string;
					zeroPaddedIds?: string;
					defaultEditor?: string;
					webPort?: string;
					autoOpenBrowser?: string;
					devkitDir?: string;
					configLocation?: string;
					taskPrefix?: string;
					git?: boolean;
					agentInstructions?: boolean;
					defaults?: boolean;
				},
			) => {
				try {
					// init targets the same directory every other command resolves (--cwd/DEVKIT_CWD, else process.cwd()).
					const cwd = await requireRuntimeCwd();
					const isRepo = await isGitRepository(cwd);
					let filesystemOnly = options.git === false;

					if (!isRepo && !filesystemOnly) {
						if (!hasInteractiveTTY) {
							abortInitialization(
								"No Git repository found and no interactive terminal is available. Run `git init` first, pass --no-git, or rerun in an interactive terminal to choose.",
							);
							return;
						}
						const repositoryMode = await clack.select({
							message: "No git repository found. How should DevKit initialize this project?",
							initialValue: "git",
							options: [
								{
									label: "Initialize a Git repository",
									value: "git",
									hint: "Use the standard Git-backed workflow",
								},
								{
									label: "Continue without Git",
									value: "filesystem",
									hint: "Use local Markdown files only",
								},
							],
						});
						if (clack.isCancel(repositoryMode)) {
							abortInitialization();
							return;
						}

						if (repositoryMode === "git") {
							await initializeGitRepository(cwd);
						} else {
							filesystemOnly = true;
						}
					}

					// Check if project is already initialized and load existing config
					await upgradeV1Project(cwd, "init");
					const core = new Core(cwd);
					const existingConfig = await core.filesystem.loadConfig();
					const isReInitialization = !!existingConfig;

					if (isReInitialization) {
						console.log(
							"Existing devkit project detected. Current configuration will be preserved where not specified.",
						);
						if (options.devkitDir !== undefined) {
							console.error(
								"The devkit directory is fixed after initialization. Re-run init without --devkit-dir for this project.",
							);
							process.exit(1);
						}
						if (options.configLocation) {
							console.error(
								"The config location is fixed after initialization. Re-run init without --config-location for this project.",
							);
							process.exit(1);
						}
					}

					// Helper function to parse boolean strings
					const parseBoolean = (value: string | undefined, defaultValue: boolean): boolean => {
						if (value === undefined) return defaultValue;
						return value.toLowerCase() === "true" || value === "1";
					};

					// Helper function to parse number strings
					const parseNumber = (value: string | undefined, defaultValue: number): number => {
						if (value === undefined) return defaultValue;
						const parsed = Number.parseInt(value, 10);
						return Number.isNaN(parsed) ? defaultValue : parsed;
					};
					function abortInitialization(message = "Aborting initialization.") {
						clack.cancel(message);
						process.exitCode = 1;
					}

					// Non-interactive mode when any flag is provided or --defaults is used
					const isNonInteractive = !!(
						options.defaults ||
						options.checkBranches ||
						options.includeRemote ||
						options.branchDays ||
						options.bypassGitHooks ||
						options.zeroPaddedIds ||
						options.defaultEditor !== undefined ||
						options.webPort ||
						options.autoOpenBrowser ||
						options.devkitDir !== undefined ||
						options.configLocation ||
						options.taskPrefix ||
						options.agentInstructions === false ||
						options.git === false
					);

					// Get project name
					let name = projectName;
					if (!name) {
						if (!hasInteractiveTTY) {
							abortInitialization(
								'Project name is required when no interactive terminal is available. Supply it with `devkit init "My Project" --defaults`.',
							);
							return;
						}
						// Offer the existing name on re-initialization, otherwise the folder name.
						const defaultName = defaultProjectName(cwd, existingConfig);
						const enteredName = await clack.text({
							message: defaultName ? `Project name (default: ${defaultName}):` : "Project name:",
							defaultValue: defaultName || undefined,
							validate: (value) => {
								if (!defaultName && !String(value ?? "").trim()) return "Project name is required.";
								return undefined;
							},
						});
						if (clack.isCancel(enteredName)) {
							abortInitialization();
							return;
						}
						name = String(enteredName ?? "").trim() || defaultName;
					}

					if (!isNonInteractive && !hasInteractiveTTY) {
						abortInitialization(
							"Initialization needs an interactive terminal for setup choices. Pass --defaults to use default settings.",
						);
						return;
					}

					let devkitDirectory: string | undefined;
					let devkitDirectorySource: "devkit" | ".devkit" | "custom" | undefined;
					let configLocation: "folder" | "root" | undefined;
					if (!isReInitialization) {
						const devkitResolution = core.filesystem.resolveDevKitDirectoryInfo();
						const defaultDevKitDirectory = devkitResolution.devkitDir ?? DEFAULT_DIRECTORIES.DEVKIT;
						const defaultDevKitSource = devkitResolution.source ?? "devkit";
						const defaultConfigLocation = devkitResolution.configSource ?? "folder";
						const normalizedDevkitDir = options.devkitDir
							? normalizeProjectDevKitDirectory(options.devkitDir)
							: undefined;
						const normalizedConfigLocation = options.configLocation?.trim().toLowerCase();
						if (options.devkitDir !== undefined && !normalizedDevkitDir) {
							console.error(
								"Invalid --devkit-dir value. Use 'devkit', '.devkit', or a project-relative path inside the project.",
							);
							process.exit(1);
						}
						if (
							normalizedConfigLocation &&
							normalizedConfigLocation !== "folder" &&
							normalizedConfigLocation !== "root"
						) {
							console.error("Invalid --config-location value. Use 'folder' or 'root'.");
							process.exit(1);
						}

						if (isNonInteractive) {
							if (normalizedDevkitDir) {
								devkitDirectory = normalizedDevkitDir;
								devkitDirectorySource =
									normalizedDevkitDir === DEFAULT_DIRECTORIES.DEVKIT ||
									normalizedDevkitDir === DEFAULT_DIRECTORIES.HIDDEN_DEVKIT
										? (normalizedDevkitDir as "devkit" | ".devkit")
										: "custom";
							} else {
								devkitDirectory = defaultDevKitDirectory;
								devkitDirectorySource = defaultDevKitSource;
							}
							configLocation =
								(normalizedConfigLocation as "folder" | "root" | undefined) ??
								(devkitDirectorySource === "custom" ? "root" : defaultConfigLocation);
							if (devkitDirectorySource === "custom" && configLocation !== "root") {
								console.error("Custom devkit directories require --config-location root.");
								process.exit(1);
							}
						} else {
							const locationPrompt = await clack.select({
								message: "Where should DevKit store project files?",
								initialValue: defaultDevKitSource,
								options: [
									{
										label: "devkit/ (default)",
										value: "devkit",
										hint: "Store tasks and config in devkit/",
									},
									{
										label: ".devkit/",
										value: ".devkit",
										hint: "Store tasks and config in .devkit/",
									},
									{
										label: "Custom project-relative path",
										value: "custom",
										hint: `DevKit will store project config in ${devkitResolution.rootConfigPath}`,
									},
								],
							});
							if (clack.isCancel(locationPrompt)) {
								abortInitialization();
								return;
							}

							devkitDirectorySource = locationPrompt as "devkit" | ".devkit" | "custom";
							if (devkitDirectorySource === "custom") {
								const customDirectory = await clack.text({
									message: "Project-relative devkit directory:",
									defaultValue:
										defaultDevKitSource === "custom" && defaultDevKitDirectory ? defaultDevKitDirectory : "",
									validate: (value) => {
										const normalized = normalizeProjectDevKitDirectory(String(value ?? ""));
										if (!normalized) {
											return "Enter a project-relative path inside the current project.";
										}
										return undefined;
									},
								});
								if (clack.isCancel(customDirectory)) {
									abortInitialization();
									return;
								}
								devkitDirectory = normalizeProjectDevKitDirectory(String(customDirectory ?? "")) ?? undefined;
								configLocation = "root";
							} else {
								devkitDirectory = devkitDirectorySource;
								const configPrompt = await clack.select({
									message: "Where should DevKit store project configuration?",
									initialValue: defaultConfigLocation,
									options: [
										{
											label: `${devkitDirectorySource}/config.yml`,
											value: "folder",
											hint: "Keep config inside the devkit folder",
										},
										{
											label: "devkit.config.yml in project root",
											value: "root",
											hint: "Keep config at project root and point to the devkit folder there",
										},
									],
								});
								if (clack.isCancel(configPrompt)) {
									abortInitialization();
									return;
								}
								configLocation = configPrompt as "folder" | "root";
							}
						}
					}

					// Get task prefix (first-time init only, preserved on re-init)
					let taskPrefix = options.taskPrefix;
					if (!taskPrefix && !isNonInteractive && !isReInitialization) {
						const enteredPrefix = await clack.text({
							message: "Task prefix (default: task):",
							// The prompt trims what it accepts below, so judge the trimmed value here too.
							validate: (value) => getTaskPrefixError(String(value ?? "").trim()),
						});
						if (clack.isCancel(enteredPrefix)) {
							abortInitialization();
							return;
						}
						taskPrefix = String(enteredPrefix ?? "").trim();
					}
					const taskPrefixError = getTaskPrefixError(taskPrefix ?? "");
					if (taskPrefixError) {
						console.error(taskPrefixError);
						process.exit(1);
					}

					const defaultAdvancedConfig = getDefaultAdvancedConfig(existingConfig);
					const applyAdvancedOptionOverrides = () => {
						const result: Partial<DevKitConfig> = { ...defaultAdvancedConfig };
						result.checkActiveBranches = parseBoolean(options.checkBranches, result.checkActiveBranches ?? true);
						if (result.checkActiveBranches) {
							result.remoteOperations = parseBoolean(options.includeRemote, result.remoteOperations ?? true);
							result.activeBranchDays = parseNumber(
								options.branchDays,
								result.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays,
							);
						} else {
							result.remoteOperations = false;
						}
						result.bypassGitHooks = parseBoolean(options.bypassGitHooks, result.bypassGitHooks ?? false);
						const paddingValue = parseNumber(options.zeroPaddedIds, result.zeroPaddedIds ?? 0);
						result.zeroPaddedIds = paddingValue > 0 ? paddingValue : undefined;
						// Only a project that has no config yet takes its editor from the environment. An existing
						// project keeps its own choice, including no editor, unless --default-editor is passed.
						result.defaultEditor =
							options.defaultEditor ??
							(existingConfig ? existingConfig.defaultEditor : process.env.EDITOR || process.env.VISUAL || undefined);
						result.defaultPort = parseNumber(options.webPort, result.defaultPort ?? 6420);
						result.autoOpenBrowser = parseBoolean(options.autoOpenBrowser, result.autoOpenBrowser ?? true);
						return result;
					};

					let advancedConfig: Partial<DevKitConfig> = { ...defaultAdvancedConfig };
					let advancedConfigured = false;
					let installShellCompletionsSelection = false;
					let completionInstallResult: CompletionInstallResult | null = null;
					let completionInstallError: string | null = null;

					if (isNonInteractive) {
						advancedConfig = applyAdvancedOptionOverrides();
					} else {
						const advancedPrompt = await clack.confirm({
							message: "Configure advanced settings now? (Runs the advanced devkit config wizard)",
							initialValue: false,
						});
						if (clack.isCancel(advancedPrompt)) {
							abortInitialization();
							return;
						}

						if (advancedPrompt) {
							const wizardResult = await runAdvancedConfigWizard({
								existingConfig,
								cancelMessage: "Aborting initialization.",
							});
							advancedConfig = { ...defaultAdvancedConfig, ...wizardResult.config };
							installShellCompletionsSelection = wizardResult.installShellCompletions;
							if (wizardResult.installShellCompletions) {
								try {
									completionInstallResult = await installCompletion();
								} catch (error) {
									completionInstallError = error instanceof Error ? error.message : String(error);
								}
							}
							advancedConfigured = true;
						}
					}
					if (filesystemOnly) {
						advancedConfig = {
							...advancedConfig,
							checkActiveBranches: false,
							remoteOperations: false,
							bypassGitHooks: false,
							autoCommit: false,
						};
					}
					const missingInstructions = resolveInitAgentInstructionFiles(cwd);
					let installInstructions = options.agentInstructions !== false;
					if (missingInstructions.length && !isNonInteractive) {
						const choice = await clack.confirm({
							message: `Install DevKit instructions in ${missingInstructions.join(" and ")}?`,
							initialValue: true,
						});
						if (clack.isCancel(choice)) {
							abortInitialization();
							return;
						}
						installInstructions = choice;
					}
					if (missingInstructions.length && !installInstructions) {
						clack.log.warn("Agents may not know how to use DevKit. Run devkit init later to install instructions.");
					}

					// Call shared core init function
					const initResult = await initializeProject(core, {
						projectName: name,
						devkitDirectory,
						devkitDirectorySource,
						configLocation,
						advancedConfig: {
							checkActiveBranches: advancedConfig.checkActiveBranches,
							remoteOperations: advancedConfig.remoteOperations,
							activeBranchDays: advancedConfig.activeBranchDays,
							bypassGitHooks: advancedConfig.bypassGitHooks,
							autoCommit: advancedConfig.autoCommit,
							zeroPaddedIds: advancedConfig.zeroPaddedIds,
							defaultEditor: advancedConfig.defaultEditor,
							definitionOfDone: advancedConfig.definitionOfDone,
							defaultPort: advancedConfig.defaultPort,
							autoOpenBrowser: advancedConfig.autoOpenBrowser,
							taskPrefix: taskPrefix || undefined,
						},
						existingConfig,
						filesystemOnly,
					});

					const config = initResult.config;
					const agentInstructions = await addAgentInstructions(
						cwd,
						core.gitOps,
						installInstructions ? missingInstructions : [],
						config.autoCommit,
					);
					const gitIntegrationDisabled = Boolean(config.filesystemOnly);

					// Show configuration summary
					const supportsColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
					const colorize = (code: string, value: string): string =>
						supportsColor ? `\u001B[${code}m${value}\u001B[0m` : value;
					const label = (value: string): string => colorize("1;36", value);
					const good = (value: string): string => colorize("32", value);
					const bad = (value: string): string => colorize("31", value);
					const muted = (value: string): string => colorize("2", value);
					const boolValue = (value: boolean): string => (value ? good("true") : bad("false"));
					const formatCompletionInstructions = (instructions: string): string =>
						instructions
							.split("\n")
							.map((line) => {
								const trimmed = line.trim();
								if (!trimmed) {
									return line;
								}
								if (/^(path=|autoload|source )/.test(trimmed)) {
									return colorize("1;32", line);
								}
								if (
									/^(To enable completions, ensure the directory is in your fpath\.|Add this to your ~\/\.zshrc:|Then restart your shell or run:)$/.test(
										trimmed,
									)
								) {
									return colorize("36", line);
								}
								return line;
							})
							.join("\n");
					const summaryLines: string[] = [`${label("Project Name:")} ${colorize("1", config.projectName)}`];
					summaryLines.push(`${label("DevKit directory:")} ${devkitDirectory ?? core.filesystem.devkitDirName}`);
					summaryLines.push(
						`${label("Config location:")} ${configLocation === "root" ? DEFAULT_FILES.ROOT_CONFIG : "folder config.yml"}`,
					);
					summaryLines.push(
						`${label("Git integration:")} ${gitIntegrationDisabled ? muted("disabled (filesystem-only)") : good("enabled")}`,
					);
					if (agentInstructions.length) {
						summaryLines.push(
							`${label("Agent instructions:")} ${good(agentInstructions.map((entry) => entry.fileName).join(", "))}`,
						);
					}
					let completionSummary: string;
					if (completionInstallResult) {
						completionSummary = `${good("installed")} to ${completionInstallResult.installPath}`;
					} else if (installShellCompletionsSelection) {
						completionSummary = `${bad("installation failed")} (${muted("see warning below")})`;
					} else if (advancedConfigured) {
						completionSummary = muted("skipped");
					} else {
						completionSummary = muted("not configured");
					}
					summaryLines.push(`${label("Shell completions:")} ${completionSummary}`);
					if (advancedConfigured || gitIntegrationDisabled) {
						summaryLines.push(label("Advanced settings:"));
						summaryLines.push(
							`  ${label("Automatic document IDs in writable sessions:")} ${boolValue(Boolean(config.autoAssignDocumentIds))}`,
						);
						summaryLines.push(`  ${label("Check active branches:")} ${boolValue(Boolean(config.checkActiveBranches))}`);
						summaryLines.push(`  ${label("Remote operations:")} ${boolValue(Boolean(config.remoteOperations))}`);
						summaryLines.push(`  ${label("Active branch days:")} ${String(config.activeBranchDays)}`);
						summaryLines.push(`  ${label("Bypass git hooks:")} ${boolValue(Boolean(config.bypassGitHooks))}`);
						summaryLines.push(`  ${label("Auto commit:")} ${boolValue(Boolean(config.autoCommit))}`);
						summaryLines.push(
							`  ${label("Zero-padded IDs:")} ${
								config.zeroPaddedIds ? `${String(config.zeroPaddedIds)} digits` : muted("disabled")
							}`,
						);
						summaryLines.push(`  ${label("Web UI port:")} ${String(config.defaultPort)}`);
						summaryLines.push(`  ${label("Auto open browser:")} ${boolValue(Boolean(config.autoOpenBrowser))}`);
						if (config.defaultEditor) {
							summaryLines.push(`  ${label("Default editor:")} ${config.defaultEditor}`);
						}
						summaryLines.push(
							`  ${label("Definition of Done defaults:")} ${
								(config.definitionOfDone ?? []).length > 0 ? config.definitionOfDone?.join(" | ") : muted("none")
							}`,
						);
					} else {
						summaryLines.push(
							`${label("Advanced settings:")} ${muted("unchanged (run `devkit config` to customize)")}`,
						);
					}
					clack.note(summaryLines.join("\n"), "Initialization Summary");

					if (completionInstallResult) {
						const instructions = completionInstallResult.instructions.trim();
						clack.note(
							[
								`${label("Path:")} ${colorize("1", completionInstallResult.installPath)}`,
								formatCompletionInstructions(instructions),
							].join("\n\n"),
							`Shell completions installed (${completionInstallResult.shell})`,
						);
					} else if (completionInstallError) {
						const indentedError = completionInstallError
							.split("\n")
							.map((line) => `  ${line}`)
							.join("\n");
						console.warn(
							`⚠️  Shell completion installation failed:\n${indentedError}\n  Run \`devkit completion install\` later to retry.\n`,
						);
					}

					// Log init result
					if (initResult.isReInitialization) {
						clack.outro(`Updated devkit project configuration: ${name}`);
					} else {
						clack.outro(`Initialized devkit project: ${name}`);
					}

					if (agentInstructions.length) clack.log.info(formatAgentInstructionResults(agentInstructions));

					// Final warning if remote operations were enabled but no git remotes are configured
					try {
						if (config.remoteOperations) {
							// Ensure git ops are ready (config not strictly required for this check)
							const hasRemotes = await core.gitOps.hasAnyRemote();
							if (!hasRemotes) {
								console.warn(
									[
										"Warning: remoteOperations is enabled but no git remotes are configured.",
										"Remote features will be skipped until a remote is added (e.g., 'git remote add origin <url>')",
										"or disable remoteOperations via 'devkit config set remoteOperations false'.",
									].join(" "),
								);
							}
						}
					} catch {
						// Ignore failures in final advisory warning
					}
				} catch (err) {
					reportCommandFailure("Failed to initialize project", err);
				}
			},
		);
}
