import { basename } from "node:path";
import { isMap, isScalar, parseDocument as parseYamlDocument } from "yaml";
import type { DevKitConfig } from "../../features/settings/types/settings.ts";
import { normalizeBrowserHostname } from "../../shared/browser-host.ts";
import { DEFAULT_STATUSES, DEVKIT_DATA_VERSION } from "../../shared/constants/index.ts";

/** Config keys stored as YAML lists. `default_assignee` also accepts a single scalar. */
type ConfigListKey =
	| "statuses"
	| "decision_statuses"
	| "labels"
	| "types"
	| "priorities"
	| "projects"
	| "default_assignee"
	| "definition_of_done";

const CONFIG_VALUE_ERROR_NAME = "ConfigValueError";

/** Reports a config value DevKit refuses to guess at, naming the file and the offending key. */
function configValueError(configPath: string, key: string, problem: string, remedy: string): Error {
	const error = new Error(
		`DevKit could not start because ${configPath} has an invalid value for "${key}"${problem ? `: ${problem}` : ""}. ${remedy}`,
	);
	error.name = CONFIG_VALUE_ERROR_NAME;
	return error;
}

/** Reports a config file that YAML could not parse as a mapping document. */
function configDocumentSyntaxError(configPath: string, reason: unknown): Error {
	const detail = (reason instanceof Error ? reason.message : String(reason)).split("\n")[0]?.trim();
	const error = new Error(
		`DevKit could not start because ${configPath} is not valid YAML${detail ? `: ${detail}` : ""}. Edit the file so it is valid YAML, then run the command again.`,
	);
	error.name = CONFIG_VALUE_ERROR_NAME;
	return error;
}

/** Reports a value YAML could not read at all. */
function configSyntaxError(configPath: string, key: string, reason: unknown): Error {
	const detail = (reason instanceof Error ? reason.message : String(reason)).split("\n")[0]?.trim();
	return configValueError(
		configPath,
		key,
		detail ?? "",
		"Edit that key so its value is valid YAML, then run the command again.",
	);
}

/** Names the shape a rejected value turned out to have, for an error a person has to act on. */
function describeConfigValue(value: unknown): string {
	if (value === undefined) return "no value DevKit could read";
	switch (typeof value) {
		case "string":
			return "a scalar";
		case "number":
			return "a number";
		case "boolean":
			return "a boolean";
		default:
			return "a mapping";
	}
}

/** Reports a value YAML read fine but the key cannot hold, such as a scalar where a list belongs. */
function configTypeError(configPath: string, key: ConfigListKey, value: unknown): Error {
	const expected = key === "default_assignee" ? "a list or a single name" : "a list";
	return configValueError(
		configPath,
		key,
		`expected ${expected}, got ${describeConfigValue(value)}`,
		`Edit that key so its value is ${expected}, then run the command again.`,
	);
}

/** True when an error already explains an unreadable config value, so it needs no extra framing. */
export function isConfigValueError(error: unknown): error is Error {
	return error instanceof Error && error.name === CONFIG_VALUE_ERROR_NAME;
}

function findOffendingYamlKey(
	document: ReturnType<typeof parseYamlDocument>,
	error: { code?: string; pos?: [number, number] },
): string | undefined {
	if (error.code === "TAB_AS_INDENT" || !error.pos || !isMap(document.contents)) {
		return undefined;
	}
	const errorPos = error.pos[0];
	let offendingKey: string | undefined;
	for (const pair of document.contents.items) {
		if (isScalar(pair.key) && typeof pair.key.value === "string" && pair.key.range && pair.key.range[0] <= errorPos) {
			offendingKey = pair.key.value;
		}
	}
	return offendingKey;
}

function readConfigListValue(
	parsedMap: Map<unknown, unknown>,
	key: ConfigListKey,
	configPath: string,
): string[] | undefined {
	if (!parsedMap.has(key)) {
		return undefined;
	}
	const parsed = parsedMap.get(key);
	if (parsed === null) {
		return key === "default_assignee" || key === "definition_of_done" ? [] : undefined;
	}
	if (Array.isArray(parsed)) {
		if (key === "definition_of_done") {
			return parsed
				.filter((item): item is string => typeof item === "string")
				.map((item) => item.trim())
				.filter((item) => item.length > 0);
		}
		return parsed.map((item) => String(item).trim()).filter((item) => item.length > 0);
	}
	if (typeof parsed === "string" && key === "default_assignee") {
		const assignee = parsed.trim();
		return assignee ? [assignee] : [];
	}
	throw configTypeError(configPath, key, parsed);
}

export function parseConfig(projectRoot: string, configPath: string, source: string): DevKitConfig {
	const content = source.replace(/^\uFEFF/, "");
	const document = parseYamlDocument(content, { uniqueKeys: false });
	const [firstError] = document.errors;
	if (firstError) {
		const offendingKey = findOffendingYamlKey(document, firstError);
		if (offendingKey) {
			throw configSyntaxError(configPath, offendingKey, firstError);
		}
		throw configDocumentSyntaxError(configPath, firstError);
	}
	if (
		document.contents !== null &&
		!(isScalar(document.contents) && document.contents.value === null) &&
		!isMap(document.contents)
	) {
		throw configDocumentSyntaxError(configPath, "expected a YAML mapping of settings");
	}
	const parsedMap = (document.toJS({ mapAsMap: true }) as Map<unknown, unknown> | null) ?? new Map<unknown, unknown>();
	const versions = isMap(document.contents)
		? document.contents.items.filter(({ key }) => isScalar(key) && key.value === "devkit_data_version")
		: [];
	if (versions.length !== 1 || parsedMap.get("devkit_data_version") !== DEVKIT_DATA_VERSION) {
		const problem =
			versions.length === 0 ? "missing schema" : versions.length > 1 ? "duplicate schema" : "unsupported schema";
		throw configValueError(
			configPath,
			"devkit_data_version",
			problem,
			`Only ${DEVKIT_DATA_VERSION} is supported. Open this data with a compatible DevKit version or restore a compatible backup.`,
		);
	}
	const config: Partial<DevKitConfig> = {};

	if (parsedMap.has("browser_hostname") && parsedMap.get("browser_hostname") !== null) {
		try {
			config.browserHostname = normalizeBrowserHostname(parsedMap.get("browser_hostname"));
		} catch (error) {
			throw configValueError(
				configPath,
				"browser_hostname",
				(error as Error).message,
				"Use a quoted hostname or IP address without a protocol, port, or path.",
			);
		}
	}

	const parseListValue = (key: ConfigListKey) => readConfigListValue(parsedMap, key, configPath);
	config.statuses = parseListValue("statuses");
	config.decisionStatuses = parseListValue("decision_statuses");
	config.labels = parseListValue("labels");
	config.types = parseListValue("types");
	config.priorities = parseListValue("priorities");
	config.projects = normalizeWorkspaceProjectsConfig(configPath, parseListValue("projects"));
	config.defaultAssignee = parseListValue("default_assignee");
	config.definitionOfDone = parseListValue("definition_of_done");

	const readString = (key: string): string | undefined => {
		if (!parsedMap.has(key)) return undefined;
		const value = parsedMap.get(key);
		if (value === null || value === undefined) return "";
		if (typeof value === "object") return undefined;
		return String(value);
	};
	const readNumber = (key: string): number | undefined => {
		const raw = readString(key);
		return raw !== undefined ? Number.parseInt(raw, 10) : undefined;
	};
	const readBoolean = (key: string): boolean | undefined => {
		if (!parsedMap.has(key)) return undefined;
		const value = parsedMap.get(key);
		if (typeof value === "boolean") return value;
		if (value === null || value === undefined) return false;
		return String(value).toLowerCase() === "true";
	};

	config.projectName = readString("project_name");
	config.defaultReporter = readString("default_reporter");
	config.defaultStatus = readString("default_status");
	config.dateFormat = readString("date_format");
	config.maxColumnWidth = readNumber("max_column_width");
	config.defaultEditor = readString("default_editor");
	config.autoOpenBrowser = readBoolean("auto_open_browser");
	config.hideEmptyColumns = readBoolean("hide_empty_columns");
	config.defaultPort = readNumber("default_port");
	config.remoteOperations = readBoolean("remote_operations");
	config.autoCommit = readBoolean("auto_commit");
	config.filesystemOnly = readBoolean("filesystem_only");
	config.zeroPaddedIds = readNumber("zero_padded_ids");
	config.bypassGitHooks = readBoolean("bypass_git_hooks");
	config.autoAssignDocumentIds = readBoolean("auto_assign_document_ids");
	config.checkActiveBranches = readBoolean("check_active_branches");
	config.activeBranchDays = readNumber("active_branch_days");
	config.onStatusChange = readString("onStatusChange");
	const taskPrefix = readString("task_prefix");
	if (taskPrefix !== undefined) {
		config.prefixes = { task: taskPrefix };
	}
	config.devkitDirectory = readString("devkit_directory");

	return {
		projectName: config.projectName || (config.projects?.length ? basename(projectRoot) : ""),
		dataVersion: DEVKIT_DATA_VERSION,
		defaultAssignee: config.defaultAssignee,
		defaultReporter: config.defaultReporter,
		statuses: config.statuses || [...DEFAULT_STATUSES],
		decisionStatuses: config.decisionStatuses,
		labels: config.labels || [],
		types: config.types,
		priorities: config.priorities,
		projects: config.projects,
		definitionOfDone: config.definitionOfDone,
		defaultStatus: config.defaultStatus,
		dateFormat: config.dateFormat || "yyyy-mm-dd",
		maxColumnWidth: config.maxColumnWidth,
		defaultEditor: config.defaultEditor,
		autoOpenBrowser: config.autoOpenBrowser,
		hideEmptyColumns: config.hideEmptyColumns,
		defaultPort: config.defaultPort,
		browserHostname: config.browserHostname,
		remoteOperations: config.remoteOperations,
		autoCommit: config.autoCommit,
		filesystemOnly: config.filesystemOnly,
		zeroPaddedIds: config.zeroPaddedIds,
		bypassGitHooks: config.bypassGitHooks,
		autoAssignDocumentIds: config.autoAssignDocumentIds,
		checkActiveBranches: config.checkActiveBranches,
		activeBranchDays: config.activeBranchDays,
		onStatusChange: config.onStatusChange,
		prefixes: config.prefixes,
		devkitDirectory: config.devkitDirectory,
	};
}

function normalizeWorkspaceProjectsConfig(configPath: string, entries: string[] | undefined): string[] | undefined {
	if (!entries) return undefined;
	const seen = new Set<string>();
	const normalized: string[] = [];
	for (const raw of entries) {
		const cleaned = raw.trim().replace(/\\/g, "/").replace(/\/+$/g, "");
		if (!cleaned || /^(?:[a-zA-Z]:)?\//.test(cleaned)) {
			throw configValueError(
				configPath,
				"projects",
				`invalid path "${raw}"`,
				"Use relative directory paths such as ./shop-fe or ../shared-auth.",
			);
		}
		if (cleaned === ".") {
			throw configValueError(
				configPath,
				"projects",
				'cannot mount "." (the workspace itself)',
				"List relative child or sibling directories instead.",
			);
		}
		const canonical = cleaned.replace(/^\.\//, "");
		if (seen.has(canonical)) {
			throw configValueError(configPath, "projects", `duplicate path "${raw}"`, "Keep each project path once.");
		}
		seen.add(canonical);
		normalized.push(cleaned);
	}
	return normalized;
}
