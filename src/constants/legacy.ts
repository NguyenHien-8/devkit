/** Read old project files and migrate the keys in place on the next save. */
export const LEGACY_CONFIG_KEYS = {
	devkit_directory: "backlog_directory",
	devkit_data_version: "backlog_data_version",
} as const;

/** Only read these as a pair when neither DevKit field was sent. */
export const LEGACY_INIT_FIELDS = {
	devkitDirectory: "backlogDirectory",
	devkitDirectorySource: "backlogDirectorySource",
} as const;
