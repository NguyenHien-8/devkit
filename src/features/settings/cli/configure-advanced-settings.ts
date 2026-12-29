import type { Core } from "../../../app/devkit.ts";
import type { DevKitConfig } from "../types/settings.ts";
import {
	type EditorAvailabilityChecker,
	type PromptRunner,
	runAdvancedConfigWizard,
} from "./advanced-config-wizard.ts";

interface ConfigureAdvancedOptions {
	promptImpl?: PromptRunner;
	isEditorAvailable?: EditorAvailabilityChecker;
	cancelMessage?: string;
}

export async function configureAdvancedSettings(
	core: Core,
	{ promptImpl, isEditorAvailable, cancelMessage = "Aborting configuration." }: ConfigureAdvancedOptions = {},
): Promise<{ mergedConfig: DevKitConfig; installShellCompletions: boolean }> {
	const existingConfig = await core.filesystem.loadConfig();
	if (!existingConfig) {
		throw new Error("No devkit project found. Initialize one first with: devkit init");
	}

	const wizardResult = await runAdvancedConfigWizard({
		existingConfig,
		cancelMessage,
		promptImpl,
		isEditorAvailable,
	});

	const mergedConfig: DevKitConfig = { ...existingConfig, ...wizardResult.config };
	await core.filesystem.saveConfig(mergedConfig);

	return {
		mergedConfig,
		installShellCompletions: wizardResult.installShellCompletions,
	};
}
