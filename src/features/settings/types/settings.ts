import type { DEVKIT_DATA_VERSION } from "../../../shared/constants/index.ts";

/**
 * Configuration for ID prefixes used in task files.
 * Allows customization of task prefix (e.g., "JIRA-", "issue-", "bug-").
 * Note: Draft prefix is always "draft" and not configurable.
 */
export interface PrefixConfig {
	/** Prefix for task IDs (default: "task") - produces IDs like TASK-1, TASK-2 */
	task: string;
}

export interface DevKitConfig {
	projectName: string;
	/** Set on every persisted project or workspace config. */
	dataVersion: typeof DEVKIT_DATA_VERSION;
	/** Assignees applied to new tasks when none are provided. Empty or unset means no default. */
	defaultAssignee?: string[];
	defaultReporter?: string;
	statuses: string[];
	decisionStatuses?: string[];
	labels: string[];
	/** Allowed task types. Defaults to DEFAULT_TASK_TYPES when not configured. */
	types?: string[];
	/** Ordered task priority labels. Defaults to High, Medium, Low when not configured. */
	priorities?: string[];
	/** Relative directory paths to child DevKit projects composed recursively under this workspace. */
	projects?: string[];
	definitionOfDone?: string[];
	defaultStatus?: string;
	dateFormat: string;
	maxColumnWidth?: number;
	defaultEditor?: string;
	autoOpenBrowser?: boolean;
	defaultPort?: number;
	/** Manually configured browser listening hostname. Defaults to 127.0.0.1; remote interfaces expose the unauthenticated API. */
	browserHostname?: string;
	/** When true, hide board columns whose status has no tasks. Columns reappear while a task is being dragged so they remain valid drop targets. Defaults to false. */
	hideEmptyColumns?: boolean;
	remoteOperations?: boolean;
	autoCommit?: boolean;
	/** Disable all Git integration for filesystem-only projects. Only reads still notice when Git replaces the record files,
	 * see `getRecordCheckouts`. */
	filesystemOnly?: boolean;
	zeroPaddedIds?: number;
	includeDateTimeInDates?: boolean; // Whether to include time in new dates
	bypassGitHooks?: boolean;
	autoAssignDocumentIds?: boolean;
	checkActiveBranches?: boolean; // Check task states across active branches (default: true)
	activeBranchDays?: number; // Maximum branch age in days. Zero includes all branches.
	/** Project-relative devkit folder when config is stored at project root in devkit.config.yml. */
	devkitDirectory?: string;
	/** Global callback command to run on any task status change. Supports $TASK_ID, $OLD_STATUS, $NEW_STATUS, $TASK_TITLE variables. */
	onStatusChange?: string;
	/** ID prefix configuration for tasks and drafts. Defaults to { task: "task", draft: "draft" } */
	prefixes?: PrefixConfig;
}

/** A new configuration can omit the version until storage applies its default. */
export type DevKitConfigInput = Omit<DevKitConfig, "dataVersion"> & { dataVersion?: typeof DEVKIT_DATA_VERSION };
