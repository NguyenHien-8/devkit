import { type Command, InvalidArgumentError, Option } from "commander";
import { isConfigValueError } from "../../infrastructure/storage/parse-config.ts";
import { toStringArray } from "../../shared/list-values.ts";
import {
	applyDefaultPlainMaxCount,
	type ListWindow,
	type ListWindowOptions,
	readListWindow,
} from "../../shared/list-window.ts";
import { type ReadOutputMode, type ReadOutputOptions, resolveReadOutputMode } from "./read-output-mode.ts";
import { reportRefusal } from "./report-refusal.ts";

export const NO_CHANGES_APPLIED = "No changes were applied.";

// Helper function for accumulating multiple CLI option values
export function createMultiValueAccumulator() {
	return (value: string, previous: string | string[]) => {
		const soFar = Array.isArray(previous) ? previous : previous ? [previous] : [];
		return [...soFar, value];
	};
}

/**
 * `--labels`, the older spelling of `-l, --label` on task create, draft create, doc create and doc adopt.
 * Existing scripts keep working with it, and help hides it so every command shows the `--label` spelling.
 * Read both spellings with `labelOptionValues`.
 */
export function olderLabelsSpelling(): Option {
	return new Option("--labels <labels>").hideHelp().argParser(createMultiValueAccumulator());
}

/** The raw values a create command received through `-l, --label` and its older spelling `--labels`. */
export function labelOptionValues(options: Record<string, unknown>): string[] {
	return [...toStringArray(options.label), ...toStringArray(options.labels)];
}

export function printMissingRequiredArgument(argumentName: string): void {
	console.error(`error: missing required argument '${argumentName}'`);
	process.exitCode = 1;
}

/**
 * Reports a command that could not finish. A config value DevKit refuses to read already states
 * the file, the key, and the fix, so it is printed as written instead of behind a stack trace.
 */
export function reportCommandFailure(summary: string, error: unknown): void {
	if (isConfigValueError(error)) {
		console.error(error.message);
	} else {
		const detail = error instanceof Error ? error.message : String(error);
		console.error(detail ? `${summary}: ${detail}` : summary);
	}
	process.exitCode = 1;
}

export function readAuthor(name: string): string {
	return name.replace(/\s+/g, " ").trim();
}

export const REVISION_FLAG = "--revision <revision>";
export const REVISION_HELP = "refuse the edit if the record has changed since this revision";
/** One note for the help of every edit command that has the flag. */
export const REVISION_NOTE =
	"If an edit replaces text that you read earlier, pass --revision with the value of its 'Revision:' line. The edit is then refused if someone changed the record in the meantime.";

/** An empty shell variable must not turn the check off, so a blank value is an error. */
export function readRevision(value: string): string {
	const revision = value.trim();
	if (!revision) throw new InvalidArgumentError("A revision cannot be blank.");
	return revision;
}

// Auto-plain fallback for commands that otherwise launch interactive UIs.
// Require both stdin and stdout to be TTY before attempting an interactive experience.
export const hasInteractiveTTY = Boolean(process.stdout.isTTY && process.stdin.isTTY);
export const shouldAutoPlain = !hasInteractiveTTY;
const plainFlagInArgv = process.argv.includes("--plain");

export function isPlainRequested(options?: { plain?: boolean }): boolean {
	return Boolean(options?.plain || plainFlagInArgv);
}

export function getReadOutputMode(options: { json?: boolean; plain?: boolean }): ReadOutputMode | null {
	try {
		return resolveReadOutputMode(options, hasInteractiveTTY);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
		return null;
	}
}

/**
 * Resolves how a listing command prints and which window of its list it prints. Every command that
 * lists tasks, drafts, milestones, documents, decisions, or search results starts here. Window and
 * count options print text, so they never open an interactive view. Returns null after reporting
 * invalid options.
 */
export async function resolveListOutput(
	options: ListWindowOptions & ReadOutputOptions & { limit?: unknown },
	command: Command,
	listOptions?: { alwaysText?: boolean },
): Promise<{ outputMode: ReadOutputMode; listWindow: ListWindow } | null> {
	const readOutputMode = getReadOutputMode(options);
	if (!readOutputMode) return null;
	const parsedWindow = await reportRefusal(() => readListWindow(options, command, process.argv.slice(2)));
	if (!parsedWindow) return null;
	const outputMode =
		readOutputMode === "interactive" && (parsedWindow.forcesText || listOptions?.alwaysText) ? "plain" : readOutputMode;
	const listWindow = applyDefaultPlainMaxCount(parsedWindow, {
		isPlainText: outputMode === "plain",
		hasExplicitLimit: options.limit !== undefined,
	});
	return { outputMode, listWindow };
}
