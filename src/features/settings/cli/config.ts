import type { Command } from "commander";
import { type CompletionInstallResult, installCompletion } from "../../../app/cli/completion.ts";
import { addHelpSchema, choiceType } from "../../../app/cli/help-schema.ts";
import { configListJson, configValueJson, printJson } from "../../../app/cli/json-output.ts";
import { hasInteractiveTTY, reportCommandFailure } from "../../../app/cli/options.ts";
import { requireProjectOrSuperprojectRoot, requireProjectRoot } from "../../../app/cli/project.ts";
import { Core } from "../../../app/index.ts";
import { DEFAULT_INIT_CONFIG } from "../../../shared/constants/index.ts";
import {
	applyCliConfigSet,
	CONFIG_AVAILABLE_KEYS,
	CONFIG_GET_KEYS,
	CONFIG_SET_KEYS,
	configReadValues,
	formatConfigGetValue,
	formatConfigListLines,
} from "../domain/config-schema.ts";
import type { DevKitConfig } from "../types/settings.ts";
import { configureAdvancedSettings } from "./configure-advanced-settings.ts";
export function getDefaultAdvancedConfig(existingConfig?: DevKitConfig | null): Partial<DevKitConfig> {
	return {
		checkActiveBranches: existingConfig?.checkActiveBranches ?? true,
		remoteOperations: existingConfig?.remoteOperations ?? true,
		activeBranchDays: existingConfig?.activeBranchDays ?? DEFAULT_INIT_CONFIG.activeBranchDays,
		bypassGitHooks: existingConfig?.bypassGitHooks ?? false,
		autoCommit: existingConfig?.autoCommit ?? false,
		zeroPaddedIds: existingConfig?.zeroPaddedIds,
		defaultEditor: existingConfig?.defaultEditor,
		definitionOfDone: existingConfig?.definitionOfDone ? [...existingConfig.definitionOfDone] : undefined,
		defaultPort: existingConfig?.defaultPort ?? 6420,
		autoOpenBrowser: existingConfig?.autoOpenBrowser ?? true,
	};
}
export function registerConfigCommands(program: Command) {
	// Config command group
	const configCmd = addHelpSchema(program.command("config"), {
		notes: [
			"Running 'devkit config' without a subcommand opens the interactive configuration wizard (requires a TTY). In non-interactive shells, use 'config list', 'config get', or 'config set'.",
		],
		examples: ["devkit config", "devkit config list", "devkit config get defaultEditor"],
	})
		.description("manage devkit configuration")
		.action(async () => {
			if (!hasInteractiveTTY) {
				console.error(
					"Interactive configuration requires a TTY. Use 'devkit config list', 'devkit config get <key>', or 'devkit config set <key> <value>'.",
				);
				process.exitCode = 1;
				return;
			}
			try {
				const cwd = await requireProjectRoot();
				const core = new Core(cwd);
				const existingConfig = await core.filesystem.loadConfig();

				if (!existingConfig) {
					console.error("No devkit project found. Initialize one first with: devkit init");
					process.exit(1);
				}

				const { mergedConfig, installShellCompletions: shouldInstallCompletions } =
					await configureAdvancedSettings(core);

				let completionResult: CompletionInstallResult | null = null;
				let completionError: string | null = null;
				if (shouldInstallCompletions) {
					try {
						completionResult = await installCompletion();
					} catch (error) {
						completionError = error instanceof Error ? error.message : String(error);
					}
				}

				console.log("\nAdvanced configuration updated.");
				console.log(`  Check active branches: ${mergedConfig.checkActiveBranches ?? true}`);
				console.log(`  Remote operations: ${mergedConfig.remoteOperations ?? true}`);
				console.log(
					`  Zero-padded IDs: ${
						typeof mergedConfig.zeroPaddedIds === "number" ? `${mergedConfig.zeroPaddedIds} digits` : "disabled"
					}`,
				);
				console.log(`  Web UI port: ${mergedConfig.defaultPort ?? 6420}`);
				console.log(`  Auto open browser: ${mergedConfig.autoOpenBrowser ?? true}`);
				console.log(`  Bypass git hooks: ${mergedConfig.bypassGitHooks ?? false}`);
				console.log(`  Auto commit: ${mergedConfig.autoCommit ?? false}`);
				console.log(`  Definition of Done defaults: ${(mergedConfig.definitionOfDone ?? []).join(" | ") || "(none)"}`);
				if (completionResult) {
					console.log(`  Shell completions: installed to ${completionResult.installPath}`);
				} else if (completionError) {
					console.log("  Shell completions: installation failed (see warning below)");
				} else {
					console.log("  Shell completions: skipped");
				}
				if (mergedConfig.defaultEditor) {
					console.log(`  Default editor: ${mergedConfig.defaultEditor}`);
				}
				if (completionResult) {
					const instructions = completionResult.instructions.trim();
					console.log(
						[
							"",
							`Shell completion script installed for ${completionResult.shell}.`,
							`  Path: ${completionResult.installPath}`,
							instructions,
							"",
						].join("\n"),
					);
				} else if (completionError) {
					const indentedError = completionError
						.split("\n")
						.map((line) => `  ${line}`)
						.join("\n");
					console.warn(
						`⚠️  Shell completion installation failed:\n${indentedError}\n  Run \`devkit completion install\` later to retry.\n`,
					);
				}
				console.log("\nUse `devkit config list` to review all configuration values.");
			} catch (err) {
				reportCommandFailure("Failed to update configuration", err);
			}
		});

	addHelpSchema(configCmd.command("get <key>"), {
		arguments: [{ name: "key", description: `Configuration key to print (${choiceType(CONFIG_GET_KEYS)})` }],
		examples: ["devkit config get defaultEditor", "devkit config get types", "devkit config get statuses --json"],
	})
		.description("get a configuration value")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (name: string, options: { json?: boolean }) => {
			try {
				const cwd = await requireProjectOrSuperprojectRoot();
				const core = new Core(cwd);
				const config = await core.filesystem.loadConfig();

				if (!config) {
					console.error("No devkit project found. Initialize one first with: devkit init");
					process.exit(1);
				}

				const key = CONFIG_GET_KEYS.find((candidate) => candidate === name);
				if (!key) {
					console.error(`Unknown config key: ${name}`);
					console.error(CONFIG_AVAILABLE_KEYS);
					process.exit(1);
				}
				const milestoneIds =
					key === "milestones" ? (await core.filesystem.listMilestones()).map((milestone) => milestone.id) : undefined;
				const values = configReadValues(config, milestoneIds);
				if (options.json) {
					printJson(configValueJson(key, values[key]));
					return;
				}
				if (key === "defaultEditor" && !values.defaultEditor) {
					console.log("defaultEditor is not set");
					process.exit(1);
				}
				console.log(formatConfigGetValue(values, key));
			} catch (err) {
				reportCommandFailure("Failed to get config value", err);
			}
		});

	addHelpSchema(configCmd.command("set <key> <value>"), {
		arguments: [
			{ name: "key", description: `Configuration key to update (${choiceType(CONFIG_SET_KEYS)})` },
			{ name: "value", description: "New value (parsed according to key type)" },
		],
		examples: [
			'devkit config set defaultEditor "code --wait"',
			"devkit config set autoCommit true",
			'devkit config set defaultAssignee "@alice,@bob"',
		],
	})
		.description("set a configuration value")
		.action(async (key: string, value: string) => {
			try {
				const cwd = await requireProjectOrSuperprojectRoot();
				const core = new Core(cwd);
				const config = await core.filesystem.loadConfig();

				if (!config) {
					console.error("No devkit project found. Initialize one first with: devkit init");
					process.exit(1);
				}

				const applied = applyCliConfigSet(config, key, value);
				if (!applied.ok) {
					for (const line of applied.errorLines) console.error(line);
					process.exit(1);
				}

				if (applied.requiresEditorValidation) {
					const { isEditorAvailable } = await import("../../../infrastructure/system/editor.ts");
					if (!(await isEditorAvailable(applied.requiresEditorValidation))) {
						console.error(`Editor command not found: ${applied.requiresEditorValidation}`);
						console.error("Please ensure the editor is installed and available in your PATH");
						process.exit(1);
					}
				}

				if (
					key === "autoAssignDocumentIds" &&
					applied.next.autoAssignDocumentIds &&
					(await core.previewDocumentAdoption()).files.length
				) {
					throw new Error("Review existing Markdown files first with devkit doc adopt --all.");
				}
				await core.filesystem.saveConfig(applied.next);
				console.log(`Set ${key} = ${value}`);
			} catch (err) {
				reportCommandFailure("Failed to set config value", err);
			}
		});

	addHelpSchema(configCmd.command("list"), {
		examples: ["devkit config list", "devkit config list --json"],
	})
		.description("list all configuration values")
		.option("--json", "print versioned machine-readable JSON output")
		.action(async (options: { json?: boolean }) => {
			try {
				const cwd = await requireProjectOrSuperprojectRoot();
				const core = new Core(cwd);
				const config = await core.filesystem.loadConfig();

				if (!config) {
					console.error("No devkit project found. Initialize one first with: devkit init");
					process.exit(1);
				}

				const milestoneIds = (await core.filesystem.listMilestones()).map((milestone) => milestone.id);
				if (options.json) {
					printJson(configListJson(configReadValues(config, milestoneIds)));
					return;
				}
				for (const line of formatConfigListLines(config, milestoneIds)) console.log(line);
			} catch (err) {
				reportCommandFailure("Failed to list config values", err);
			}
		});
}
