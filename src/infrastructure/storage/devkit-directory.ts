import { readFileSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { parseDocument } from "yaml";
import { relativeProjectDirectory } from "../../../shared/text.ts";
import { DEFAULT_DIRECTORIES, DEFAULT_FILES } from "../../shared/constants/index.ts";

export type DevKitDirectorySource = "devkit" | ".devkit" | "custom";
export type DevKitConfigSource = "folder" | "root";

export interface DevKitDirectoryResolution {
	projectRoot: string;
	devkitDir: string | null;
	devkitPath: string | null;
	source: DevKitDirectorySource | null;
	configPath: string | null;
	configSource: DevKitConfigSource | null;
	rootConfigPath: string;
	rootConfigExists: boolean;
}

interface DevKitConfigMetadata {
	projectName: string | null;
	devkitDirectory: string | null;
	hasSubprojects: boolean;
}

function directoryExists(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}

function fileExists(path: string): boolean {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
}

function parseDevKitConfigMetadata(content: string): DevKitConfigMetadata | null {
	const settings = parseDocument(content, { uniqueKeys: false }).toJS({ mapAsMap: true });
	if (!(settings instanceof Map)) return null;
	const scalar = (value: unknown) => (value === undefined || typeof value === "object" ? null : String(value));
	const directory = settings.get("devkit_directory");
	return {
		projectName: scalar(settings.get("project_name")),
		devkitDirectory: normalizeProjectDevKitDirectory(scalar(directory)),
		hasSubprojects: settings.has("projects"),
	};
}

function readRootDevKitConfigMetadata(rootConfigPath: string): DevKitConfigMetadata | null {
	if (!fileExists(rootConfigPath)) {
		return null;
	}
	try {
		const metadata = parseDevKitConfigMetadata(readFileSync(rootConfigPath, "utf8"));
		return metadata?.projectName || metadata?.hasSubprojects ? metadata : null;
	} catch {
		return null;
	}
}

function resolveFolderConfigPath(devkitPath: string): string | null {
	const primary = join(devkitPath, DEFAULT_FILES.CONFIG);
	if (fileExists(primary)) {
		return primary;
	}
	const alternate = join(devkitPath, DEFAULT_FILES.CONFIG_YAML);
	return fileExists(alternate) ? alternate : null;
}

function resolveBuiltInDevKitDirectory(projectRoot: string): {
	devkitDir: string;
	devkitPath: string;
	source: "devkit" | ".devkit";
} | null {
	const defaultDevKitPath = join(projectRoot, DEFAULT_DIRECTORIES.DEVKIT);
	const hiddenDevKitPath = join(projectRoot, DEFAULT_DIRECTORIES.HIDDEN_DEVKIT);
	const defaultDevKitExists = directoryExists(defaultDevKitPath);
	const hiddenDevKitExists = directoryExists(hiddenDevKitPath);
	const defaultConfigPath = defaultDevKitExists ? resolveFolderConfigPath(defaultDevKitPath) : null;
	const hiddenConfigPath = hiddenDevKitExists ? resolveFolderConfigPath(hiddenDevKitPath) : null;

	if (defaultConfigPath) {
		return {
			devkitDir: DEFAULT_DIRECTORIES.DEVKIT,
			devkitPath: defaultDevKitPath,
			source: "devkit",
		};
	}

	if (hiddenConfigPath) {
		return {
			devkitDir: DEFAULT_DIRECTORIES.HIDDEN_DEVKIT,
			devkitPath: hiddenDevKitPath,
			source: ".devkit",
		};
	}

	if (defaultDevKitExists) {
		return {
			devkitDir: DEFAULT_DIRECTORIES.DEVKIT,
			devkitPath: defaultDevKitPath,
			source: "devkit",
		};
	}

	if (hiddenDevKitExists) {
		return {
			devkitDir: DEFAULT_DIRECTORIES.HIDDEN_DEVKIT,
			devkitPath: hiddenDevKitPath,
			source: ".devkit",
		};
	}

	return null;
}

export function resolveDevKitDirectoryFromRootConfig(
	projectRoot: string,
	devkitDirectory: string | null | undefined,
	allowMissingBuiltIn = false,
): DevKitDirectoryResolution {
	const rootConfigPath = join(projectRoot, DEFAULT_FILES.ROOT_CONFIG);
	const configuredDevKitDir = normalizeProjectDevKitDirectory(devkitDirectory);
	if (configuredDevKitDir) {
		const configuredDevKitPath = join(projectRoot, configuredDevKitDir);
		const configuredSource: DevKitDirectorySource =
			configuredDevKitDir === DEFAULT_DIRECTORIES.DEVKIT
				? "devkit"
				: configuredDevKitDir === DEFAULT_DIRECTORIES.HIDDEN_DEVKIT
					? ".devkit"
					: "custom";
		return {
			projectRoot,
			devkitDir: configuredDevKitDir,
			devkitPath: configuredDevKitPath,
			source: configuredSource,
			configPath: rootConfigPath,
			configSource: "root",
			rootConfigPath,
			rootConfigExists: true,
		};
	}

	const builtIn = resolveBuiltInDevKitDirectory(projectRoot);
	if (builtIn) {
		return {
			projectRoot,
			devkitDir: builtIn.devkitDir,
			devkitPath: builtIn.devkitPath,
			source: builtIn.source,
			configPath: rootConfigPath,
			configSource: "root",
			rootConfigPath,
			rootConfigExists: true,
		};
	}

	if (allowMissingBuiltIn) {
		return {
			projectRoot,
			devkitDir: DEFAULT_DIRECTORIES.DEVKIT,
			devkitPath: join(projectRoot, DEFAULT_DIRECTORIES.DEVKIT),
			source: "devkit",
			configPath: rootConfigPath,
			configSource: "root",
			rootConfigPath,
			rootConfigExists: true,
		};
	}

	return {
		projectRoot,
		devkitDir: null,
		devkitPath: null,
		source: null,
		configPath: null,
		configSource: null,
		rootConfigPath,
		rootConfigExists: true,
	};
}

export function normalizeProjectDevKitDirectory(value: string | null | undefined): string | null {
	return relativeProjectDirectory(String(value ?? ""), normalize);
}

/** A root config without a folder choice may select a built-in folder that a workspace is about to create. */
export function hasAutomaticProjectDirectory(projectRoot: string): boolean {
	const metadata = readRootDevKitConfigMetadata(join(projectRoot, DEFAULT_FILES.ROOT_CONFIG));
	return metadata !== null && !metadata.devkitDirectory;
}

export function resolveDevKitDirectory(projectRoot: string): DevKitDirectoryResolution {
	const rootConfigPath = join(projectRoot, DEFAULT_FILES.ROOT_CONFIG);
	const rootConfigExists = fileExists(rootConfigPath);

	if (rootConfigExists) {
		const metadata = readRootDevKitConfigMetadata(rootConfigPath);
		if (metadata) {
			return resolveDevKitDirectoryFromRootConfig(projectRoot, metadata.devkitDirectory, metadata.hasSubprojects);
		}
	}

	const builtIn = resolveBuiltInDevKitDirectory(projectRoot);
	if (!builtIn) {
		return {
			projectRoot,
			devkitDir: null,
			devkitPath: null,
			source: null,
			configPath: null,
			configSource: null,
			rootConfigPath,
			rootConfigExists,
		};
	}

	const folderConfigPath = resolveFolderConfigPath(builtIn.devkitPath);
	return {
		projectRoot,
		devkitDir: builtIn.devkitDir,
		devkitPath: builtIn.devkitPath,
		source: builtIn.source,
		configPath: folderConfigPath,
		configSource: folderConfigPath ? "folder" : null,
		rootConfigPath,
		rootConfigExists,
	};
}

/** The effective record and config paths, independent of the Git checkout that owns each file. */
export interface LocalDataLocation {
	directory: string;
	dataRoot: string;
	configPath: string;
	configSource: DevKitConfigSource;
}

export function localDataLocation(resolution: DevKitDirectoryResolution): LocalDataLocation {
	const directory = resolution.devkitDir ?? DEFAULT_DIRECTORIES.DEVKIT;
	const dataRoot = resolution.devkitPath ?? join(resolution.projectRoot, DEFAULT_DIRECTORIES.DEVKIT);
	return {
		directory,
		dataRoot,
		configPath: resolution.configPath ?? join(dataRoot, DEFAULT_FILES.CONFIG),
		configSource: resolution.configSource ?? "folder",
	};
}
