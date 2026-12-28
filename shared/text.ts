/** Quote one argument for the shell commands printed by both CLIs. */
export function quoteShellArgument(argument: string): string {
	return /^[\w@+:,./-]+$/.test(argument) ? argument : `'${argument.replaceAll("'", "'\\''")}'`;
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Preserve order and duplicates. Callers decide whether an empty list clears a setting. */
export function trimmedValues(values: readonly string[]): string[] {
	return values.map((value) => value.trim()).filter(Boolean);
}

export function commaValues(values: readonly string[]): string[] {
	return trimmedValues(values.flatMap((value) => value.split(",")));
}

export function listPageSummary(
	page: { skip: number; items: readonly unknown[]; total: number; nextSkip: number | null },
	command: (skip: number) => string,
): string {
	const { skip, items, total, nextSkip } = page;
	const range = items.length ? `${skip + 1}-${skip + items.length}` : "0";
	const summary = `Showing ${range} of ${total} items.`;
	return nextSkip === null ? summary : `${summary} Next: ${command(nextSkip)}`;
}

export function relativeDisplayPath(relativePath: string): string {
	if (!relativePath) return ".";
	return relativePath.startsWith(".") ? relativePath : "./" + relativePath;
}
/** Reject absolute and escaping project directories. Node also normalizes platform path segments. */
export function relativeProjectDirectory(value: string, normalizePath?: (path: string) => string): string | null {
	const trimmed = value.trim();
	if (!trimmed || /^(?:[a-zA-Z]:)?[\\/]/.test(trimmed)) return null;
	const normalized = (normalizePath ? normalizePath(trimmed) : trimmed).replace(/\\/g, "/").replace(/\/+$/g, "");
	if (!normalized || normalized === "." || normalized === ".." || normalized.startsWith("../")) return null;
	return normalized;
}
