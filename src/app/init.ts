import { basename } from "node:path";
import { applyFilesystemOnlyCascade } from "../features/settings/domain/config-schema.ts";
import { getTaskPrefixError } from "../features/settings/domain/prefix-config.ts";
import type { DevKitConfig } from "../features/settings/types/settings.ts";
import { normalizeProjectDevKitDirectory } from "../infrastructure/storage/devkit-directory.ts";
import { normalizeBrowserHostname } from "../shared/browser-host.ts";
import { DEFAULT_INIT_CONFIG, DEVKIT_DATA_VERSION } from "../shared/constants/index.ts";
import type { Core } from "./devkit.ts";
import { isProjectDataCurrent } from "./upgrade-v1.ts";

/** At a filesystem root the folder name is empty, so the user must supply one. */
export function defaultProjectName(folder: string, config?: DevKitConfig | null): string {
	return config?.projectName || basename(folder);
}

export interface InitializeProjectOptions {
	projectName: string;
	devkitDirectory?: string;
	devkitDirectorySource?: "devkit" | ".devkit" | "custom";
	configLocation?: "folder" | "root";
	filesystemOnly?: boolean;
	advancedConfig?: {
		checkActiveBranches?: boolean;
		remoteOperations?: boolean;
		activeBranchDays?: number;
		bypassGitHooks?: boolean;
		autoCommit?: boolean;
		zeroPaddedIds?: number;
		defaultEditor?: string;
		definitionOfDone?: string[];
		defaultPort?: number;
		autoOpenBrowser?: boolean;
		/** Custom task prefix (e.g., "JIRA"). Only set during first init, read-only after. */
		taskPrefix?: string;
	};
	/** Existing config for re-initialization */
	existingConfig?: DevKitConfig | null;
}

export interface InitializeProjectResult {
	success: boolean;
	projectName: string;
	isReInitialization: boolean;
	config: DevKitConfig;
}

/**
 * Core initialization logic shared between CLI and browser.
 * Both CLI and browser validate input before calling this function.
 */
export async function initializeProject(
	core: Core,
	options: InitializeProjectOptions,
): Promise<InitializeProjectResult> {
	const { projectName, advancedConfig = {}, existingConfig, filesystemOnly = false } = options;

	const isReInitialization = !!existingConfig;
	const taskPrefixError = getTaskPrefixError(advancedConfig.taskPrefix ?? "");
	if (taskPrefixError) {
		throw new Error(taskPrefixError);
	}
	const effectiveFilesystemOnly = filesystemOnly || existingConfig?.filesystemOnly === true;
	const normalizedAdvancedConfig = effectiveFilesystemOnly
		? applyFilesystemOnlyCascade(advancedConfig, true)
		: advancedConfig;
	const hasDefaultEditorOverride = Object.hasOwn(normalizedAdvancedConfig, "defaultEditor");
	const hasZeroPaddedIdsOverride = Object.hasOwn(normalizedAdvancedConfig, "zeroPaddedIds");
	const hasDefinitionOfDoneOverride = Object.hasOwn(normalizedAdvancedConfig, "definitionOfDone");

	const d = DEFAULT_INIT_CONFIG;
	const baseConfig: DevKitConfig = {
		projectName,
		statuses: ["To Do", "In Progress", "Done"],
		labels: [],
		defaultStatus: "To Do",
		dateFormat: "yyyy-mm-dd",
		maxColumnWidth: 20,
		filesystemOnly: effectiveFilesystemOnly || d.filesystemOnly,
		autoCommit: normalizedAdvancedConfig.autoCommit ?? existingConfig?.autoCommit ?? d.autoCommit,
		remoteOperations:
			normalizedAdvancedConfig.remoteOperations ?? existingConfig?.remoteOperations ?? d.remoteOperations,
		bypassGitHooks: normalizedAdvancedConfig.bypassGitHooks ?? existingConfig?.bypassGitHooks ?? d.bypassGitHooks,
		checkActiveBranches:
			normalizedAdvancedConfig.checkActiveBranches ?? existingConfig?.checkActiveBranches ?? d.checkActiveBranches,
		activeBranchDays:
			normalizedAdvancedConfig.activeBranchDays ?? existingConfig?.activeBranchDays ?? d.activeBranchDays,
		defaultPort: normalizedAdvancedConfig.defaultPort ?? existingConfig?.defaultPort ?? d.defaultPort,
		autoOpenBrowser: normalizedAdvancedConfig.autoOpenBrowser ?? existingConfig?.autoOpenBrowser ?? d.autoOpenBrowser,
		prefixes: existingConfig?.prefixes || {
			task: normalizedAdvancedConfig.taskPrefix || "task",
		},
	};
	const config: DevKitConfig = {
		...baseConfig,
		...(existingConfig ?? {}),
		projectName,
		dataVersion: isProjectDataCurrent(existingConfig) ? existingConfig?.dataVersion : DEVKIT_DATA_VERSION,
		filesystemOnly: effectiveFilesystemOnly || d.filesystemOnly,
		autoCommit: normalizedAdvancedConfig.autoCommit ?? existingConfig?.autoCommit ?? d.autoCommit,
		remoteOperations:
			normalizedAdvancedConfig.remoteOperations ?? existingConfig?.remoteOperations ?? d.remoteOperations,
		bypassGitHooks: normalizedAdvancedConfig.bypassGitHooks ?? existingConfig?.bypassGitHooks ?? d.bypassGitHooks,
		checkActiveBranches:
			normalizedAdvancedConfig.checkActiveBranches ?? existingConfig?.checkActiveBranches ?? d.checkActiveBranches,
		activeBranchDays:
			normalizedAdvancedConfig.activeBranchDays ?? existingConfig?.activeBranchDays ?? d.activeBranchDays,
		defaultPort: normalizedAdvancedConfig.defaultPort ?? existingConfig?.defaultPort ?? d.defaultPort,
		browserHostname: normalizeBrowserHostname(existingConfig?.browserHostname ?? d.browserHostname),
		autoOpenBrowser: normalizedAdvancedConfig.autoOpenBrowser ?? existingConfig?.autoOpenBrowser ?? d.autoOpenBrowser,
		prefixes: existingConfig?.prefixes || {
			task: normalizedAdvancedConfig.taskPrefix || "task",
		},
		...(hasDefaultEditorOverride && normalizedAdvancedConfig.defaultEditor
			? { defaultEditor: normalizedAdvancedConfig.defaultEditor }
			: {}),
		...(hasZeroPaddedIdsOverride &&
		typeof normalizedAdvancedConfig.zeroPaddedIds === "number" &&
		normalizedAdvancedConfig.zeroPaddedIds > 0
			? { zeroPaddedIds: normalizedAdvancedConfig.zeroPaddedIds }
			: {}),
		...(hasDefinitionOfDoneOverride && Array.isArray(normalizedAdvancedConfig.definitionOfDone)
			? { definitionOfDone: [...normalizedAdvancedConfig.definitionOfDone] }
			: {}),
	};
	if (hasDefaultEditorOverride && !normalizedAdvancedConfig.defaultEditor) {
		delete config.defaultEditor;
	}
	if (
		hasZeroPaddedIdsOverride &&
		!(typeof normalizedAdvancedConfig.zeroPaddedIds === "number" && normalizedAdvancedConfig.zeroPaddedIds > 0)
	) {
		delete config.zeroPaddedIds;
	}
	if (hasDefinitionOfDoneOverride && !Array.isArray(normalizedAdvancedConfig.definitionOfDone)) {
		delete config.definitionOfDone;
	}

	if (isReInitialization) {
		await core.filesystem.saveConfig(config);
	} else {
		const normalizedDevKitDirectory = normalizeProjectDevKitDirectory(options.devkitDirectory);
		const inferredDevKitDirectorySource = normalizedDevKitDirectory
			? normalizedDevKitDirectory === ".devkit"
				? ".devkit"
				: normalizedDevKitDirectory === "devkit"
					? "devkit"
					: "custom"
			: undefined;
		if (
			options.devkitDirectorySource &&
			inferredDevKitDirectorySource &&
			options.devkitDirectorySource !== inferredDevKitDirectorySource
		) {
			throw new Error("DevKit directory source and devkit directory value must agree.");
		}
		const effectiveDevKitDirectorySource = options.devkitDirectorySource ?? inferredDevKitDirectorySource;
		if (effectiveDevKitDirectorySource === "custom" && !normalizedDevKitDirectory) {
			throw new Error("DevKit directory must be a valid project-relative path.");
		}
		const effectiveConfigLocation =
			options.configLocation ?? (effectiveDevKitDirectorySource === "custom" ? "root" : "folder");
		if (effectiveDevKitDirectorySource === "custom" && effectiveConfigLocation !== "root") {
			throw new Error("Custom devkit directories require root config discovery.");
		}
		const selectedDevKitDirectory =
			normalizedDevKitDirectory ?? (effectiveDevKitDirectorySource === ".devkit" ? ".devkit" : "devkit");
		core.filesystem.setDevKitDirectory(selectedDevKitDirectory);
		core.filesystem.setConfigLocation(effectiveConfigLocation);
		await core.filesystem.ensureDevKitStructure();
		// An existing collection needs the same review as an older project.
		const unreadable: string[] = [];
		const existingDocs = await core.filesystem.listDocuments(unreadable);
		config.autoAssignDocumentIds = !unreadable.length && !existingDocs.some((doc) => doc.kind === "file");
		await core.filesystem.saveConfig(config);
		await core.ensureConfigLoaded();
	}

	return {
		success: true,
		projectName,
		isReInitialization,
		config,
	};
}
